/**
 * A boss's death is tallied once on the run, as a kill of its tier and a boss
 * defeat (R-9.1, R-12.13), on the tick its rewards are granted.
 */

import { describe, expect, it } from "vitest";
import { BOSS_DEFS } from "@/content/bosses";
import { startBossEncounter, stepBossEncounters } from "@/sim/boss";
import { buildRunResult } from "@/sim/progression";
import { makeSim } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";

describe("R-12.13: boss defeats are tallied on the run", () => {
  it("R-12.13/R-9.1: a dead boss counts once as a defeat and as a kill of its tier", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 5,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    });
    h.step(1);
    const world = h.sim.world;
    const run = world.progression;
    const def = BOSS_DEFS.find((d) => !d.isFinal)!;
    const handle = world.handles.alloc();
    const encounter = startBossEncounter(world, def, 1, 1, handle);

    // Control: a living boss tallies nothing.
    stepBossEncounters(h.sim, 1);
    expect(run.bossesDefeated).toBe(0);
    expect(run.killsByTier[def.tier]).toBe(0);

    encounter.fsm.health = 0;
    stepBossEncounters(h.sim, 1);
    expect(run.bossesDefeated).toBe(1);
    expect(run.killsByTier[def.tier]).toBe(1);

    // The reward latch makes the tally once-only, however long the DEAD state lasts.
    stepBossEncounters(h.sim, 1);
    stepBossEncounters(h.sim, 1);
    expect(run.bossesDefeated).toBe(1);
    expect(run.killsByTier[def.tier]).toBe(1);

    // And the terminal payload reports it (the system passes the run's tally).
    world.run.outcome = "lost";
    const result = buildRunResult({
      world,
      killsByTier: run.killsByTier,
      bossesDefeated: run.bossesDefeated,
    });
    expect(result.bossesDefeated).toBe(1);
    expect(result.totalKills).toBe(1);
  });
});
