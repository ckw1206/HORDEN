import { describe, expect, it } from "vitest";
import { cinderBolt } from "@/content/abilities";
import { startRunLoadout, ensureProgression, progressionFor } from "@/sim/progression";
import { LEVEL_UP_GRACE_TICKS } from "@/sim/progression";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";

/**
 * The **registered** `LevelUpSystem` (`02` §5.3 row 9). The FSM's transitions are
 * unit-tested in `level-up-fsm.test.ts`; these tests prove the FSM is wired into
 * the production tick: a crossed threshold enters `LEVEL_UP`, and `R-9.13`'s
 * discard runs when the run has ended.
 *
 * Every `it("…")` names its rule ID, whole-token (`15` §5 M3).
 */

function simForFix(): SimHarness {
  return makeSim({
    content: createFixtureSpec(),
    runSeed: 4242,
    mode: "classic",
    creatureId: "creature.default",
    difficulty: "Normal",
  });
}

describe("LevelUpSystem — the level-up FSM runs in the production tick (R-9.8)", () => {
  it("R-9.8: a pending level enters LEVEL_UP through the registered system", () => {
    const harness = simForFix();
    startRunLoadout(harness.sim.world, cinderBolt);
    const run = ensureProgression(harness.sim.world);
    run.pendingLevelCount = 1;

    harness.step(1);

    expect(harness.sim.world.run.phase).toBe("LEVEL_UP");
    expect(run.levelUpState).toBe("LU_GRACE");
  });

  it("R-9.8: after grace the system reaches LU_PRESENT and offers a screen", () => {
    const harness = simForFix();
    startRunLoadout(harness.sim.world, cinderBolt);
    const run = ensureProgression(harness.sim.world);
    run.pendingLevelCount = 1;

    // One tick enters grace, then the grace ticks elapse.
    harness.step(LEVEL_UP_GRACE_TICKS + 1);

    expect(run.levelUpState).toBe("LU_PRESENT");
    const offered = harness.drainEvents().filter((e) => e.kind === "LevelUpOffered");
    expect(offered).toHaveLength(1);
  });

  it("R-9.13: a level-up queued while the run has ended is discarded", () => {
    const harness = simForFix();
    startRunLoadout(harness.sim.world, cinderBolt);
    const run = ensureProgression(harness.sim.world);
    run.pendingLevelCount = 2;
    run.levelUpState = "LU_PRESENT";
    // The run has advanced to results (the player died, R-18.7).
    harness.sim.world.run.phase = "RUN_RESULTS";

    harness.step(1);

    expect(run.pendingLevelCount).toBe(0);
    expect(run.levelUpState).toBe("LU_IDLE");
    expect(progressionFor(harness.sim.world)).toBe(run);
  });
});
