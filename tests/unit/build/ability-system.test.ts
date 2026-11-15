import { describe, expect, it } from "vitest";
import { cinderBolt, pyreCataclysm, tideLance } from "@/content/abilities";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import {
  createAbilityInstance,
  setAbilitySlots,
  setAbilityTargetOracle,
  type AbilityInstance,
  type AbilitySlots,
} from "@/sim/abilities";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";
import { equip, newHarness, tape } from "../abilities/ability-harness";

/**
 * The **registered** `AbilitySystem` (`02` §5.3 row 7, `10-modules.md` §3.1). The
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

describe("ultimate press edges (R-14.6, R-18.2)", () => {
  /** Equip `pyre_cataclysm` with its cooldown at exactly 2 ticks (R-5.15). */
  function ultimateAtTwoTicks(): { h: SimHarness; ult: AbilityInstance } {
    const h = newHarness();
    const ult = equip(h.sim, [], pyreCataclysm).ultimate!;
    ult.startCooldown();
    while (ult.cooldownRemainingTicks > 2) ult.tickCooldown();
    return { h, ult };
  }

  function pressFrame(seq: number, pressed: number): InputFrame {
    return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: pressed, pressed, seq };
  }

  function ultimateCasts(h: SimHarness): number {
    return h.drainEvents().filter((e) => e.kind === "UltimateUsed").length;
  }

  it("one latched frame read by two ticks casts the ultimate zero times (R-18.2)", () => {
    const { h, ult } = ultimateAtTwoTicks();
    const latched = tape(0, true).at(7);
    // One latched frame, two ticks: the edge is consumed by the first tick — the
    // rejecting one — so the ready second tick sees no press ("A `pressed` bit is
    // consumed by exactly one tick", `01` R-18.2; `08` §10.6).
    h.step(1, { at: () => latched });
    h.step(1, { at: () => latched });
    expect(ultimateCasts(h)).toBe(0);
    expect(ult.cooldownRemainingTicks).toBe(0);
  });

  it("the same held press across distinct frames casts exactly once (R-14.6)", () => {
    const { h } = ultimateAtTwoTicks();
    h.step(1, { at: () => pressFrame(7, INPUT_BUTTON.ULTIMATE) }); // cooldown 2 -> 1: rejects
    h.step(1, { at: () => pressFrame(8, INPUT_BUTTON.ULTIMATE) }); // cooldown ready: casts
    h.step(1, { at: () => pressFrame(9, 0) }); // released: no edge
    expect(ultimateCasts(h)).toBe(1);
  });
});
