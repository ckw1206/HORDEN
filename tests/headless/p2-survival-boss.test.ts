/**
 * P2 whole-run gate, Survival: the play bot survives, with no invulnerability, until the first
 * periodic boss starts, and the boss entity is observed (`01` R-1.12, R-12.11, R-16.5).
 *
 * The gate is a fixed seed set, not one seed (`DECISIONS.md` D-568): whether one bot run lives
 * to the boss turns on that run's luck, so a single-seed gate moves whenever the offers change.
 */

import { describe, expect, it } from "vitest";

import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { stepSimulation } from "@/sim";
import { stateHash } from "@/sim/hash";
import { PlayBot, driveRun } from "../harness/play-bot";

/** Measured: the first periodic boss starts before tick 12,000 on every seed. */
const MAX_TICKS = 30_000;
/**
 * The fixed seeds, played as the Emberling on Easy. Measured (D-568), identical on emulated
 * linux/amd64 and darwin arm64: 10 of 11 reach the first periodic boss (seed 3 does not).
 */
const SEEDS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
/** Seeds that must reach the boss: measured 10 of 11, no seed of margin. */
const MIN_REACH_BOSS = 10;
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

describe("P2 Survival to the first periodic boss (bot, Easy, seeds 2-12)", () => {
  /*
   * The timeout is this test's own, from measured runtime: a run to the boss took 0.6 s a seed on
   * darwin arm64 and 1.35 s under emulated linux/amd64. The budget is the slower figure times the
   * run count times 10, headroom for a CI host slower than either machine (not measured there)
   * and loaded.
   */
  it(
    "survives to the first periodic boss on at least 10 of 11 seeds and observes it spawn, deterministically (R-1.12, R-12.11, R-16.5)",
    // 12 runs (11 seeds and the replay) × 1.35 s × 10 ≈ 170 s.
    { timeout: 170_000 },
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
