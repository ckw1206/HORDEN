/**
 * P2 whole-run gate, Survival: the play bot survives, with no invulnerability, until the first
 * periodic boss starts, and the boss entity is observed (`01` R-1.12, R-12.11, R-16.5).
 */

import { describe, expect, it } from "vitest";

import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { stepSimulation } from "@/sim";
import { stateHash } from "@/sim/hash";
import { PlayBot, driveRun } from "../harness/play-bot";

/** Measured: the first periodic boss starts before tick 12,000 on this seed. */
const MAX_TICKS = 30_000;
/**
 * Seed 2: seed 1's bot dies before the boss since a new ability may replace a skill when the
 * slots are full (R-10.9, `DECISIONS.md` D-568); seeds 2 to 12 all reach it, with identical runs
 * on emulated linux/amd64 and darwin arm64.
 */
const SEED = 2;

function runSurvival() {
  const sim = createRunSim({
    runSeed: SEED,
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
    bossTick,
    phase: w.run.phase,
    level: w.progression.level,
    hash: stateHash(w),
    stats: bot.stats,
    bossHealth: bot.bossMaxHealth(),
    runTimeS: w.run.runTimeS,
  };
}

describe("P2 Survival to the first periodic boss (bot, Easy)", { timeout: 300_000 }, () => {
  it("survives to the first periodic boss and observes it spawn (R-1.12, R-12.11)", () => {
    const a = runSurvival();
    expect(a.bossTick).toBeGreaterThan(0);
    expect(a.phase).not.toBe("RUN_RESULTS");
    expect(a.bossHealth).toBeGreaterThan(0);
    expect(a.stats.emptyOffers).toBe(0);
    expect(a.stats.minHealthFrac).toBeGreaterThan(0);
    // R-16.5: a second run of the same seed is identical.
    const b = runSurvival();
    expect(b.bossTick).toBe(a.bossTick);
    expect(b.hash).toBe(a.hash);
    console.log(
      JSON.stringify({
        bossTick: a.bossTick,
        runTimeS: a.runTimeS,
        level: a.level,
        bossHealth: a.bossHealth,
      }),
    );
  });
});
