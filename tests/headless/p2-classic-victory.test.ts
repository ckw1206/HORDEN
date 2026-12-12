/**
 * P2 whole-run gate, Classic: the play bot (`tests/harness/play-bot`) drives seeded Classic runs
 * through regions 1 -> 2 (Guardian) -> 3 to the final boss on real content, with no
 * invulnerability and no state writes (`01` R-1.11, R-1.12, R-12.2, R-12.13, R-12.14, R-15.3,
 * R-15.4, R-16.5).
 *
 * The gate is a fixed seed set, not one seed (`DECISIONS.md` D-568, D-582): whether one bot run
 * wins, is hurt early or is struck by a boss move turns on that run's luck, so a single-seed gate
 * keeps moving whenever the offers change. The victory flow is asserted as a count over seeds
 * 1 to 40 on Easy with the mid build (`tests/harness/mid-build.ts`, D-569), as the roadmap's P2
 * gate names; R-12.14 is asserted in a real run by standing still in front of the final boss.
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
import { midBuildFor } from "../harness/mid-build";
import { PlayBot, driveRun, type BotStats } from "../harness/play-bot";

/**
 * The fixed seeds, 1 to 40, played as the Emberling (a Mage, `R-20.1`, `R-20.2`) on Easy with the
 * mid build: a contiguous range chosen before measuring, large enough that two standard deviations
 * of the counts below leave a margin of several seeds, and short enough that each seed-set test
 * stays within a few minutes on one core. Measured (D-582, D-569), identical on emulated
 * linux/amd64 and darwin arm64, run for run: 40 of 40 win, between ticks 26,435 and 36,306; 32 of
 * them lose health before region 3 (seeds 12, 13, 14, 15, 29, 31, 36 and 39 do not), and none goes
 * the whole run without losing health; 40 of 40 reach the final boss, and standing still in front
 * of it each takes 1 to 4 boss-move hits.
 */
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
/** Victories required: p̂ = 40/40 = 1, so the rule-of-three bound applies: 40 − 3 = 37. */
const MIN_VICTORIES = 37;
/** Victories hurt before region 3 required: p̂ = 32/40 = 0.8, floor(32 − 2·sqrt(6.4)) = floor(26.94) = 26. */
const MIN_HURT_VICTORIES = 26;
/**
 * Victories never hurt over the whole run allowed, a count that must stay rare: p̂ = 0/40 = 0, so
 * the rule-of-three bound applies: at most 3 (D-582).
 */
const MAX_NEVER_HURT_VICTORIES = 3;
/** Seeds that must reach the final boss: p̂ = 40/40 = 1, so the rule-of-three bound applies: 40 − 3 = 37. */
const MIN_REACH_FINAL_BOSS = 37;
/** Ticks of empty input in front of the final boss (20 s at 60 Hz). */
const STAND_TICKS = 1200;
/** The seed the determinism and vacuity checks replay. */
const HASH_SEED = 1;
/** Hard cap on a run, ticks. Measured: victory between ticks 26,435 and 36,306. */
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
  /** Health the player had lost when it entered region 3, or `null` if it never did. */
  readonly healthLostAtRegion3: number | null;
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
    { runSeed: seed, mode: "classic", creatureId: "emberling", difficulty: "Easy" },
    content,
    events,
    midBuildFor("emberling"),
  );
  const bot = new PlayBot(sim, content, "easy");
  const w = sim.world;
  let healthLostAtRegion3: number | null = null;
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
        if (healthLostAtRegion3 === null && w.stage.regionIndex === 3) {
          healthLostAtRegion3 = bot.stats.healthLost;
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
    healthLostAtRegion3,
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
    healthLostAtRegion3: r.healthLostAtRegion3,
    healthLost: r.stats.healthLost,
    finalBossTick: r.finalBossTick,
    bossMoveHits: r.bossMoveHits,
  });
}

describe("P2 Classic whole run (bot, Easy, mid build, seeds 1-40)", () => {
  const runs: RunResult[] = [];

  /*
   * The two seed-set tests carry their own timeouts: about 3 times the duration the CI unit job
   * measured for each, scaled by the ticks this build's runs take against the measured build's
   * (the runs' cost is close to linear in ticks). The single-run tests fit the suite's 120 s
   * default.
   */
  it(
    "wins at least 37 of 40 seeds, at least 26 of the victories were hurt before region 3 and at most 3 were never hurt (R-1.11, R-12.13, R-15.4)",
    // CI 381.3 s × (1,204,735 / 1,039,291 ticks = 1.159) × 3 ≈ 1,326 s.
    { timeout: 1_326_000 },
    () => {
      for (const seed of SEEDS) runs.push(runClassic(seed));
      console.log(runs.map(summary).join("\n"));
      const victories = runs.filter((r) => r.outcome === "victory");
      // The three counts are soft assertions checked first, so each reports its own failure even
      // when a per-run assertion below fails too. No invulnerability is shown by counts, not per
      // victory, because a bot run can dodge every hit and still win: enough victories lose
      // health before region 3, and few lose none over the whole run. "Hurt" is health actually
      // lost (`BotStats.healthLost`), not a lower health fraction, which a max-health gain gives.
      const hurt = victories.filter(
        (r) => r.healthLostAtRegion3 !== null && r.healthLostAtRegion3 > 0,
      );
      const neverHurt = victories.filter((r) => r.stats.healthLost === 0);
      expect.soft(victories.length, "victories").toBeGreaterThanOrEqual(MIN_VICTORIES);
      expect
        .soft(hurt.length, "victories hurt before region 3")
        .toBeGreaterThanOrEqual(MIN_HURT_VICTORIES);
      expect
        .soft(neverHurt.length, "victories never hurt over the whole run")
        .toBeLessThanOrEqual(MAX_NEVER_HURT_VICTORIES);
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
    // CI 477.0 s (run 45829956097, the gate files sharing the runner's cores since D-596) × 3 ≈ 1,431 s.
    { timeout: 1_431_000 },
    () => {
      const stood = SEEDS.map((seed) => runClassic(seed, { standAtFinalBoss: STAND_TICKS }));
      console.log(stood.map(summary).join("\n"));
      const reached = stood.filter((r) => r.finalBossTick >= 0);
      expect(reached.length, "seeds that reach the final boss").toBeGreaterThanOrEqual(
        MIN_REACH_FINAL_BOSS,
      );
      // A player standing still can fall to the horde before the boss's first move: a run that
      // ended in failure inside the stand window with no hit is excused (D-668: seed 38 now does).
      const alive = reached.filter(
        (r) => !(r.outcome === "failure" && r.ticks - r.finalBossTick < STAND_TICKS),
      );
      for (const r of alive.length > 0 ? alive : reached) {
        expect(r.bossMoveHits, `seed ${r.seed}: boss moves landed (R-12.14)`).toBeGreaterThan(0);
      }
    },
  );
});
