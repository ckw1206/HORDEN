/**
 * P2 whole-run gate, Classic: the play bot (`tests/harness/play-bot`) drives seeded Classic runs
 * through regions 1 -> 2 (Guardian) -> 3 to the final boss on real content, with no
 * invulnerability and no state writes (`01` R-1.11, R-1.12, R-12.2, R-12.13, R-12.14, R-15.3,
 * R-15.4, R-16.5).
 *
 * The gate is a fixed seed set, not one seed (`DECISIONS.md` D-568): whether one bot run wins,
 * is hurt early or is struck by a boss move turns on that run's luck, so a single-seed gate
 * keeps moving whenever the offers change. The victory flow is asserted as a count over seeds
 * 1 to 8; R-12.14 is asserted in a real run by standing still in front of the final boss.
 */

import { describe, expect, it } from "vitest";

import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { BOSS_MOVE_EFFECTS, BOSS_SLAM_ZONE_ABILITY_ID } from "@/content/bosses";
import type { EventSink } from "@/core/contracts";
import { stepSimulation } from "@/sim";
import { stateHash } from "@/sim/hash";
import { essenceLedgerTotal } from "@/sim/progression";
import { PlayBot, driveRun, type BotStats } from "../harness/play-bot";

/**
 * The fixed seeds, played as the Emberling (a Mage, `R-20.1`, `R-20.2`) on Normal. Measured
 * (D-568), identical on emulated linux/amd64 and darwin arm64: 7 of 8 win (seed 8 loses in
 * region 1); 6 of the 7 winners are hurt before region 3 (seed 7 enters it unhurt); 7 of 8
 * reach the final boss, and standing still in front of it each takes 2 to 4 boss-move hits.
 */
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
/** Victories required of {@link SEEDS}: measured 7, one seed of margin. */
const MIN_VICTORIES = 6;
/** Victories hurt before region 3 required: measured 6 of 7, one seed of margin. */
const MIN_HURT_VICTORIES = 5;
/** Seeds that must reach the final boss for the R-12.14 check: measured 7, one of margin. */
const MIN_REACH_FINAL_BOSS = 6;
/** Ticks of empty input in front of the final boss (20 s at 60 Hz). */
const STAND_TICKS = 1200;
/** The seed the determinism and vacuity checks replay. */
const HASH_SEED = 1;
/** Hard cap on a run, ticks. Measured: victory between ticks 29,000 and 38,000. */
const MAX_TICKS = 100_000;
/** Tick at which the vacuity run perturbs one frame. */
const MUTATE_TICK = 5000;

const BOSS_MOVE_IDS: ReadonlySet<string> = new Set<string>([
  ...BOSS_MOVE_EFFECTS.map((e) => e.id as string),
  BOSS_SLAM_ZONE_ABILITY_ID as string,
]);

interface RunResult {
  readonly seed: number;
  readonly hash: bigint;
  readonly ticks: number;
  readonly phase: string;
  readonly regionIndex: number;
  readonly stats: BotStats;
  readonly bossesDefeated: number;
  readonly guardianKills: number;
  readonly ledgerSum: number;
  readonly essenceEarned: number;
  readonly outcome: string | null;
  readonly unlocksEarned: readonly string[];
  readonly resultEssence: number | null;
  /** The bot's lowest health fraction when it entered region 3, or `null` if it never did. */
  readonly minHealthAtRegion3: number | null;
  /** The tick the final boss was first seen, or -1. */
  readonly finalBossTick: number;
  /** Boss-move hits on the player from the tick the final boss was first seen on (`R-12.14`). */
  readonly bossMoveHits: number;
}

function runClassic(
  seed: number,
  opts: {
    readonly mutateTick?: number;
    readonly emptyInput?: boolean;
    readonly maxTicks?: number;
    /** Send empty input for this many ticks once the final boss is seen, then stop. */
    readonly standAtFinalBoss?: number;
  } = {},
): RunResult {
  let bossMoveHits = 0;
  let finalBossTick = -1;
  const events: EventSink = {
    emit(event): void {
      if (event.kind !== "DamageDealt") return;
      // Only hits after the final boss is on the field count (R-12.14); an earlier Guardian hit does not.
      if (
        finalBossTick >= 0 &&
        BOSS_MOVE_IDS.has((event as unknown as { abilityId: string }).abilityId)
      ) {
        bossMoveHits += 1;
      }
    },
  };
  const content = loadRunContent();
  const sim = createRunSim(
    { runSeed: seed, mode: "classic", creatureId: "emberling", difficulty: "Normal" },
    content,
    events,
  );
  const bot = new PlayBot(sim, content, "normal");
  const w = sim.world;
  let minHealthAtRegion3: number | null = null;
  const stand = opts.standAtFinalBoss;
  driveRun(
    sim,
    bot,
    (f) => {
      let frame = f;
      if (opts.mutateTick !== undefined && w.tick === opts.mutateTick) {
        frame = { ...f, move: { x: -f.move.x || 1, y: -f.move.y } };
      }
      if (stand !== undefined && finalBossTick >= 0) {
        frame = { ...f, move: { x: 0, y: 0 }, buttons: 0, pressed: 0 };
      }
      stepSimulation(sim, 1, frame);
    },
    {
      maxTicks: opts.maxTicks ?? MAX_TICKS,
      ...(opts.emptyInput === true ? { emptyInput: true } : {}),
      onTick: () => {
        if (minHealthAtRegion3 === null && w.stage.regionIndex === 3) {
          minHealthAtRegion3 = bot.stats.minHealthFrac;
        }
        if (
          finalBossTick < 0 &&
          w.stage.regionIndex === 3 &&
          w.stage.state === "GATE_ENCOUNTER" &&
          bot.bossCount() > 0
        ) {
          finalBossTick = w.tick;
        }
        return stand !== undefined && finalBossTick >= 0 && w.tick >= finalBossTick + stand;
      },
    },
  );
  const result = sim.terminationScratch.result as {
    outcome: string;
    unlocksEarned: readonly string[];
    essenceEarned: number;
  } | null;
  return {
    seed,
    hash: stateHash(w),
    ticks: w.tick,
    phase: w.run.phase,
    regionIndex: w.stage.regionIndex,
    stats: bot.stats,
    bossesDefeated: w.progression.bossesDefeated,
    guardianKills: w.progression.killsByTier.guardian ?? 0,
    ledgerSum: essenceLedgerTotal(w.progression.essenceLedger),
    essenceEarned: w.progression.essenceEarned,
    outcome: result?.outcome ?? null,
    unlocksEarned: result?.unlocksEarned ?? [],
    resultEssence: result?.essenceEarned ?? null,
    minHealthAtRegion3,
    finalBossTick,
    bossMoveHits,
  };
}

/** One line per run for the log, so a moved threshold names the seed that moved it. */
function summary(r: RunResult): string {
  return JSON.stringify({
    seed: r.seed,
    outcome: r.outcome ?? r.phase,
    ticks: r.ticks,
    minHealthAtRegion3: r.minHealthAtRegion3,
    finalBossTick: r.finalBossTick,
    bossMoveHits: r.bossMoveHits,
  });
}

describe("P2 Classic whole run (bot, Normal, seeds 1-8)", () => {
  const runs: RunResult[] = [];

  /*
   * The two seed-set tests carry their own timeouts, from measured runtime: a whole run took
   * 2.3 s a seed on darwin arm64 and 3.1 s under emulated linux/amd64; a stand run 2.7 s and
   * 2.4 s. Each budget is the slower figure times the run count times 10, headroom for a CI host
   * slower than either machine (not measured there) and loaded. The single-run tests fit the
   * suite's 120 s default.
   */
  it(
    "wins at least 6 of 8 seeds and at least 5 of the victories were hurt before region 3 (R-1.11, R-12.13, R-15.4)",
    // 8 runs × 3.1 s × 10 ≈ 250 s.
    { timeout: 250_000 },
    () => {
      for (const seed of SEEDS) runs.push(runClassic(seed));
      console.log(runs.map(summary).join("\n"));
      const victories = runs.filter((r) => r.outcome === "victory");
      for (const r of runs) {
        // R-10.15 / D-92: no offer was ever empty. R-15.4: the ledger sums to the earned total.
        expect(r.stats.emptyOffers, `seed ${r.seed}`).toBe(0);
        expect(r.ledgerSum, `seed ${r.seed}`).toBe(r.essenceEarned);
      }
      for (const r of victories) {
        const at = (region: number, state: string) =>
          r.stats.gates.find((g) => g.regionIndex === region && g.state === state);
        expect(r.phase).toBe("RUN_RESULTS");
        expect(r.regionIndex).toBe(3);
        expect(r.guardianKills, `seed ${r.seed}`).toBe(1);
        expect(r.bossesDefeated, `seed ${r.seed}`).toBe(2);
        expect(r.stats.minHealthFrac, `seed ${r.seed}: no invulnerability`).toBeLessThan(1);
        expect(r.stats.picks).toBeGreaterThan(0);
        expect(r.stats.roundPicks).toBeGreaterThan(0);
        expect(r.stats.dashes).toBeGreaterThan(0);
        expect(r.stats.ultimates).toBeGreaterThan(0);
        expect(r.unlocksEarned).toContain("aquafin");
        expect(r.unlocksEarned).toContain("thornback");
        expect(r.ledgerSum).toBe(r.resultEssence);
        // R-11.5: D is logged at each stage gate and rises across regions.
        for (const [region, state] of [
          [1, "WAVE_COMPLETE"],
          [1, "PORTAL_SPAWNED"],
          [2, "GATE_ENCOUNTER"],
          [2, "PORTAL_SPAWNED"],
          [3, "GATE_ENCOUNTER"],
        ] as const) {
          expect(at(region, state)?.d, `seed ${r.seed} gate R${region} ${state}`).toBeGreaterThan(
            0,
          );
        }
        expect(at(3, "GATE_ENCOUNTER")!.d).toBeGreaterThan(at(1, "PORTAL_SPAWNED")!.d);
      }
      expect(victories.length).toBeGreaterThanOrEqual(MIN_VICTORIES);
      const hurt = victories.filter(
        (r) => r.minHealthAtRegion3 !== null && r.minHealthAtRegion3 < 1,
      );
      expect(hurt.length, "victories hurt before region 3").toBeGreaterThanOrEqual(
        MIN_HURT_VICTORIES,
      );
    },
  );

  it("is deterministic: a second run of one seed gives the same hash (R-16.5)", () => {
    const first = runClassic(HASH_SEED);
    const again = runClassic(HASH_SEED);
    expect(again.hash).toBe(first.hash);
    expect(again.ticks).toBe(first.ticks);
    expect(again.outcome).toBe(first.outcome);
  });

  it("is not vacuous: one mutated frame changes the hash (R-16.5)", () => {
    const mutated = runClassic(HASH_SEED, { mutateTick: MUTATE_TICK, maxTicks: 8000 });
    const reference = runClassic(HASH_SEED, { maxTicks: 8000 });
    expect(mutated.hash).not.toBe(reference.hash);
  });

  it("the bot's input matters: an emptied input stream does not get past region 1 (control)", () => {
    const idle = runClassic(HASH_SEED, { emptyInput: true, maxTicks: 20_000 });
    expect(idle.regionIndex).toBe(1);
    expect(idle.outcome).not.toBe("victory");
  });

  it(
    "boss moves land on a player standing in front of the final boss, on every seed that reaches it (R-12.14)",
    // 8 runs × 2.7 s × 10 ≈ 220 s.
    { timeout: 220_000 },
    () => {
      const stood = SEEDS.map((seed) => runClassic(seed, { standAtFinalBoss: STAND_TICKS }));
      console.log(stood.map(summary).join("\n"));
      const reached = stood.filter((r) => r.finalBossTick >= 0);
      expect(reached.length, "seeds that reach the final boss").toBeGreaterThanOrEqual(
        MIN_REACH_FINAL_BOSS,
      );
      for (const r of reached) {
        expect(r.bossMoveHits, `seed ${r.seed}: boss moves landed (R-12.14)`).toBeGreaterThan(0);
      }
    },
  );
});
