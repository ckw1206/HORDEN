/**
 * P2 whole-run gate, Classic: the play bot (`tests/harness/play-bot`) drives seeded Classic runs
 * through regions 1 -> 2 (Guardian) -> 3 to the final boss on real content, with no
 * invulnerability and no state writes (`01` R-1.11, R-1.12, R-12.2, R-12.13, R-12.14, R-15.3,
 * R-15.4, R-16.5).
 *
 * The gate is a fixed seed set, not one seed (`DECISIONS.md` D-568, D-582): whether one bot run
 * wins, is hurt early or is struck by a boss move turns on that run's luck, so a single-seed gate
 * keeps moving whenever the offers change. The victory flow is asserted as a count over seeds
 * 1 to 40; R-12.14 is asserted in a real run by standing still in front of the final boss.
 *
 * Each count's threshold is `floor(n·p̂ − 2·sqrt(n·p̂·(1 − p̂)))` for the `n = 40` seeds and the
 * rate `p̂` measured on the build whose runs are identical on linux/amd64 and darwin arm64
 * (D-582): two binomial standard deviations below the measured count, so a change that leaves
 * the bot's real rate alone keeps passing while one that halves it fails. At `p̂ = 1` or `p̂ = 0`
 * that formula leaves no margin, so the rule-of-three bound applies instead: `n − 3` at `p̂ = 1`,
 * at most 3 at `p̂ = 0` (D-582).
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
 * The fixed seeds, 1 to 40, played as the Emberling (a Mage, `R-20.1`, `R-20.2`) on Normal: a
 * contiguous range chosen before measuring, large enough that two standard deviations of the
 * counts below leave a margin of several seeds, and short enough that each seed-set test stays
 * within a few minutes on one core. Measured (D-582), identical on emulated linux/amd64 and darwin
 * arm64, run for run: 27 of 40 win (seeds 3, 4, 6, 8, 9, 10, 11, 15, 19, 24, 29, 31 and 39 lose);
 * 24 of the winners are hurt before region 3 (seeds 14, 21 and 30 enter it unhurt, and seed 14 wins without losing any health); 28 of 40 reach
 * the final boss, and standing still in front of it each takes 2 to 4 boss-move hits.
 */
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
/** Victories required: p̂ = 27/40 = 0.675, floor(27 − 2·sqrt(40 · 0.675 · 0.325)) = floor(21.08) = 21. */
const MIN_VICTORIES = 21;
/** Victories hurt before region 3 required: p̂ = 24/40 = 0.6, floor(24 − 2·sqrt(9.6)) = floor(17.80) = 17. */
const MIN_HURT_VICTORIES = 17;
/** Seeds that must reach the final boss: p̂ = 28/40 = 0.7, floor(28 − 2·sqrt(8.4)) = floor(22.20) = 22. */
const MIN_REACH_FINAL_BOSS = 22;
/** Ticks of empty input in front of the final boss (20 s at 60 Hz). */
const STAND_TICKS = 1200;
/** The seed the determinism and vacuity checks replay. */
const HASH_SEED = 1;
/** Hard cap on a run, ticks. Measured: victory between ticks 28,963 and 42,263. */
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

describe("P2 Classic whole run (bot, Normal, seeds 1-40)", () => {
  const runs: RunResult[] = [];

  /*
   * The two seed-set tests carry their own timeouts, from measured runtime with the other bot
   * files running in parallel and the darwin and linux/amd64 runs at the same time: a whole run
   * took 2.6 s a seed on darwin arm64 and 5.2 s under emulated linux/amd64; a stand run 1.9 s
   * and 2.8 s. Each budget is the slower figure times the
   * run count times 10, headroom for a CI host slower than either machine (not measured there)
   * and loaded. The single-run tests fit the suite's 120 s default.
   */
  it(
    "wins at least 21 of 40 seeds and at least 17 of the victories were hurt before region 3 (R-1.11, R-12.13, R-15.4)",
    // 40 runs × 5.2 s × 10 ≈ 2,080 s.
    { timeout: 2_080_000 },
    () => {
      for (const seed of SEEDS) runs.push(runClassic(seed));
      console.log(runs.map(summary).join("\n"));
      const victories = runs.filter((r) => r.outcome === "victory");
      // The two counts are soft assertions checked first, so each reports its own failure even
      // when a per-run assertion below fails too. No invulnerability is shown by the count of
      // victories hurt before region 3, not per victory: a bot run can dodge every hit and still
      // win (seed 14).
      const hurt = victories.filter(
        (r) => r.minHealthAtRegion3 !== null && r.minHealthAtRegion3 < 1,
      );
      expect.soft(victories.length, "victories").toBeGreaterThanOrEqual(MIN_VICTORIES);
      expect
        .soft(hurt.length, "victories hurt before region 3")
        .toBeGreaterThanOrEqual(MIN_HURT_VICTORIES);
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
    // 40 runs × 2.8 s × 10 ≈ 1,120 s.
    { timeout: 1_120_000 },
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
