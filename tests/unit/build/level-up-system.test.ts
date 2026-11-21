import { describe, expect, it } from "vitest";
import { cinderBolt } from "@/content/abilities";
import { attrMaxHealth } from "@/content/upgrades";
import {
  deliverLevelUpSelection,
  startRunLoadout,
  ensureProgression,
  progressionFor,
} from "@/sim/progression";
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

  it("R-10.11/R-9.8: a selection delivered to the registered system applies the upgrade to the run", () => {
    // The join the unit tests missed: `applyUpgrade`'s own tests call it
    // directly, and the FSM's tests use a fake context — nothing drove the
    // registered `LevelUpSystem` through a real level-up and observed the
    // effect on the run. This does (the M3 gate defect).
    const harness = simForFix();
    startRunLoadout(harness.sim.world, cinderBolt);
    const run = ensureProgression(harness.sim.world);
    run.pendingLevelCount = 1;

    // Reach LU_PRESENT (offers generated at the end of grace).
    harness.step(LEVEL_UP_GRACE_TICKS + 1);
    expect(run.levelUpState).toBe("LU_PRESENT");
    harness.drainEvents(); // discard the LevelUpOffered from the screen

    // Deliver the player's selection through the named source (R-9.8/05 §3.2).
    deliverLevelUpSelection(
      run,
      { kind: "apply", upgradeDefId: attrMaxHealth.id },
      harness.sim.world.slots,
    );
    expect(run.levelUpState).toBe("LU_APPLY");

    // Two ticks run the level-up out: LU_APPLY (applyUpgrade) then LU_EXIT.
    harness.step(2);

    // Observable 1: the effect is on the run's persistent core (R-10.7/R-10.11).
    const recorded = run.appliedCounts.find((c) => c.id === attrMaxHealth.id);
    expect(recorded?.count).toBe(1);
    // attrMaxHealth carries a percentage max-health modifier; it is now in the
    // run's modifier list (the input `recomputeStatBlock` folds).
    expect(run.modifiers).toHaveLength(1);
    expect(run.modifiers[0]).toMatchObject({ sourceId: attrMaxHealth.id });

    // Observable 2: UpgradeApplied was emitted (05 §5.5).
    const applied = harness.drainEvents().filter((e) => e.kind === "UpgradeApplied");
    expect(applied).toHaveLength(1);
    expect(applied[0]).toMatchObject({
      kind: "UpgradeApplied",
      upgradeDefId: attrMaxHealth.id,
      newLevel: 1,
    });

    // The FSM closed the level-up: queue spent, session back to RUN_ACTIVE.
    expect(run.levelUpState).toBe("LU_IDLE");
    expect(harness.sim.world.run.phase).toBe("RUN_ACTIVE");
  });

  it("R-10.11: two distinct selections through the system accumulate on the run", () => {
    const harness = simForFix();
    startRunLoadout(harness.sim.world, cinderBolt);
    const run = ensureProgression(harness.sim.world);
    run.pendingLevelCount = 2;

    harness.step(LEVEL_UP_GRACE_TICKS + 1); // -> LU_PRESENT
    deliverLevelUpSelection(
      run,
      { kind: "apply", upgradeDefId: attrMaxHealth.id },
      harness.sim.world.slots,
    );
    harness.step(2); // apply #1 -> LU_EXIT -> queue 1 -> LU_PRESENT
    expect(run.appliedCounts.find((c) => c.id === attrMaxHealth.id)?.count).toBe(1);

    deliverLevelUpSelection(
      run,
      { kind: "apply", upgradeDefId: attrMaxHealth.id },
      harness.sim.world.slots,
    );
    harness.step(2); // apply #2 -> LU_EXIT -> queue 0 -> LU_IDLE
    expect(run.appliedCounts.find((c) => c.id === attrMaxHealth.id)?.count).toBe(2);
    // Two applications accumulated in the run's modifier list (R-10.7).
    expect(run.modifiers).toHaveLength(2);
    expect(run.levelUpState).toBe("LU_IDLE");
  });
});
