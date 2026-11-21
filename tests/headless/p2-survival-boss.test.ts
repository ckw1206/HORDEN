/**
 * P2 whole-run gate, Survival: the play bot survives, with no invulnerability, until the first
 * periodic boss starts, and the boss entity is observed (`01` R-1.12, R-12.11, R-16.5).
 *
 * The gate is a fixed seed set, not one seed (`DECISIONS.md` D-568, D-582): whether one bot run
 * lives to the boss turns on that run's luck, so a single-seed gate moves whenever the offers
 * change. The threshold is `floor(n·p̂ − 2·sqrt(n·p̂·(1 − p̂)))` for the `n = 40` seeds and the rate
 * `p̂` measured on the build whose runs are identical on linux/amd64 and darwin arm64 (D-582). At
 * `p̂ = 1` or `p̂ = 0` that formula leaves no margin, so the rule-of-three bound applies instead:
 * `n − 3` at `p̂ = 1`, at most 3 at `p̂ = 0` (D-582).
 */

import { describe, expect, it } from "vitest";

import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { stepSimulation } from "@/sim";
import { stateHash } from "@/sim/hash";
import { PlayBot, driveRun } from "../harness/play-bot";

/** Measured: the first periodic boss starts before tick 12,000 on every seed. */
const MAX_TICKS = 30_000;
/**
 * The fixed seeds, 1 to 40, played as the Emberling on Easy: a contiguous range chosen before
 * measuring, the size of the Classic gate's set. Measured (D-582), identical on emulated
 * linux/amd64 and darwin arm64, run for run: 40 of 40 reach the first periodic boss, between
 * ticks 10,819 and 10,827.
 */
const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
/**
 * Seeds that must reach the boss: p̂ = 40/40 = 1, where floor(40 − 2·sqrt(40 · 1 · 0)) = 40 leaves
 * no margin, so the rule-of-three bound applies: n − 3 = 40 − 3 = 37 (D-582).
 */
const MIN_REACH_BOSS = 37;
/** The seed the determinism check replays. */
const HASH_SEED = 2;

function runSurvival(seed: number) {
  const sim = createRunSim({
    runSeed: seed,
    mode: "survival",
    creatureId: "emberling",
    difficulty: "Easy",
  });
  const bot = new PlayBot(sim, loadRunContent(), "easy");
  const w = sim.world;
  let bossTick = -1;
  driveRun(sim, bot, (f) => stepSimulation(sim, 1, f), {
    maxTicks: MAX_TICKS,
    onTick: () => {
      if (bot.bossCount() > 0) {
        bossTick = w.tick;
        return true;
      }
      return false;
    },
  });
  return {
    seed,
    bossTick,
    phase: w.run.phase,
    level: w.progression.level,
    hash: stateHash(w),
    stats: bot.stats,
    bossHealth: bot.bossMaxHealth(),
    runTimeS: w.run.runTimeS,
  };
}

describe("P2 Survival to the first periodic boss (bot, Easy, seeds 1-40)", () => {
  /*
   * The timeout is this test's own, from measured runtime with the other bot files running in
   * parallel and the darwin and linux/amd64 runs at the same time: a run to the boss took 1.7 s a
   * seed on darwin arm64 and 2.8 s under emulated linux/amd64. The budget is the slower figure times the run count times 10, headroom for a CI
   * host slower than either machine (not measured there) and loaded.
   */
  it(
    "survives to the first periodic boss on at least 37 of 40 seeds and observes it spawn, deterministically (R-1.12, R-12.11, R-16.5)",
    // 41 runs (40 seeds and the replay) × 2.8 s × 10 ≈ 1,150 s.
    { timeout: 1_150_000 },
    () => {
      const runs = SEEDS.map((seed) => runSurvival(seed));
      console.log(
        runs
          .map((r) =>
            JSON.stringify({ seed: r.seed, bossTick: r.bossTick, phase: r.phase, level: r.level }),
          )
          .join("\n"),
      );
      for (const r of runs) expect(r.stats.emptyOffers, `seed ${r.seed}`).toBe(0);
      const reached = runs.filter((r) => r.bossTick > 0);
      expect(reached.length, "seeds that reach the boss").toBeGreaterThanOrEqual(MIN_REACH_BOSS);
      for (const r of reached) {
        expect(r.phase, `seed ${r.seed}`).not.toBe("RUN_RESULTS");
        expect(r.bossHealth, `seed ${r.seed}`).toBeGreaterThan(0);
        expect(r.stats.minHealthFrac, `seed ${r.seed}`).toBeGreaterThan(0);
      }
      // R-16.5: a second run of one seed is identical.
      const a = runs.find((r) => r.seed === HASH_SEED)!;
      const b = runSurvival(HASH_SEED);
      expect(b.bossTick).toBe(a.bossTick);
      expect(b.hash).toBe(a.hash);
    },
  );
});
