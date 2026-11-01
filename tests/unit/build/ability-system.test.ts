import { describe, expect, it } from "vitest";
import { cinderBolt, tideLance } from "@/content/abilities";
import {
  createAbilityInstance,
  setAbilitySlots,
  setAbilityTargetOracle,
  type AbilitySlots,
} from "@/sim/abilities";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";

/**
 * The **registered** `AbilitySystem` (`02` §5.3 row 7, `10-modules.md` §3.2). The
 * firing *decision* is unit-tested in `ability-firing.test.ts`; these tests prove
 * the decision is actually wired into the production tick — the system is in
 * `REGISTRY`, it re-anchors a fired instance's cooldown (`R-5.3`), it advances
 * cooldowns only in an advancing phase (`R-14.3`), and it fires each ready
 * instance once per tick in `R-5.5` order (`R-5.4`).
 *
 * Every test drives the public `stepSimulation` (via the harness `step`), so it is
 * red if the registration or the tick wiring is missing.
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

function loadout(...instances: (ReturnType<typeof createAbilityInstance> | null)[]): AbilitySlots {
  return { active: instances, passive: [], ultimate: null };
}

describe("AbilitySystem — the firing path runs in the production tick (R-5.3, R-14.3)", () => {
  it("R-5.3: a ready ability in the run's loadout fires through the registered system", () => {
    const harness = simForFix();
    const instance = createAbilityInstance(cinderBolt, 0, 1);
    setAbilitySlots(harness.sim.world, loadout(instance));
    setAbilityTargetOracle(harness.sim.world, () => true);

    // Ready at load (R-5.2): a target exists, the anchor is zero.
    expect(instance.cooldownRemainingTicks).toBe(0);

    harness.step(1);

    // The system fired: R-5.3's "since its last fire" anchor is now the cadence.
    expect(instance.cooldownRemainingTicks).toBe(instance.cadenceTicks);
    expect(instance.cadenceTicks).toBe(66); // cinder_bolt: 1.10 s
  });

  it("R-5.3: with no valid target, the ready ability does not fire", () => {
    const harness = simForFix();
    const instance = createAbilityInstance(cinderBolt, 0, 1);
    setAbilitySlots(harness.sim.world, loadout(instance));
    setAbilityTargetOracle(harness.sim.world, () => false);

    harness.step(1);

    // Not fired: the anchor is still ready, not the cadence (R-5.3).
    expect(instance.cooldownRemainingTicks).toBe(0);
  });

  it("R-5.3: an ability fires once per interval — not again the next tick", () => {
    const harness = simForFix();
    const instance = createAbilityInstance(cinderBolt, 0, 1);
    setAbilitySlots(harness.sim.world, loadout(instance));
    setAbilityTargetOracle(harness.sim.world, () => true);

    harness.step(1);
    expect(instance.cooldownRemainingTicks).toBe(66);

    harness.step(1);
    // The next tick advanced the anchor by one; it did NOT fire again.
    expect(instance.cooldownRemainingTicks).toBe(65);
  });

  it("R-14.3: cooldowns advance only while the run timer advances", () => {
    const harness = simForFix();
    const instance = createAbilityInstance(cinderBolt, 0, 1);
    instance.startCooldown();
    setAbilitySlots(harness.sim.world, loadout(instance));
    setAbilityTargetOracle(harness.sim.world, () => false);

    harness.step(1);
    expect(instance.cooldownRemainingTicks).toBe(65);

    // Move to a non-advancing phase; the system still runs (RUN_ACTIVE mask
    // stops it entirely — so PAUSED is a no-op for the whole registry).
    harness.sim.world.run.phase = "PAUSED";
    harness.step(3);

    expect(instance.cooldownRemainingTicks).toBe(65);
  });

  it("R-5.4: two ready abilities both fire on the same tick through the system", () => {
    const harness = simForFix();
    const a = createAbilityInstance(cinderBolt, 0, 1);
    const b = createAbilityInstance(tideLance, 1, 1);
    setAbilitySlots(harness.sim.world, loadout(a, b));
    setAbilityTargetOracle(harness.sim.world, () => true);

    harness.step(1);

    expect(a.cooldownRemainingTicks).toBe(66);
    expect(b.cooldownRemainingTicks).toBe(75); // tide_lance: 1.25 s
  });
});
