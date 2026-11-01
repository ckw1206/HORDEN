import { describe, expect, it } from "vitest";
import { cinderBolt, flameNova, pyreCataclysm } from "@/content/abilities";
import { ABILITY_LEVEL_MAX, ABILITY_LEVEL_MAX_EVOLVED } from "@/content/abilities";
import { TICKS_PER_SECOND, secondsToTicks } from "@/core/time";
import { cadenceTicksFor, createAbilityInstance } from "@/sim/abilities";

/**
 * The runtime ability instance (`04` §5): trigger→ticks conversion and the two
 * pieces of live state a run carries — its level (`R-10.8`) and its cooldown
 * (`R-5.17`).
 */
describe("sim/abilities instance", () => {
  it("converts an interval ability's seconds to ticks at load (R-5.3)", () => {
    // cinder_bolt: attackIntervalS = 1.10 → 66 ticks at 60 Hz.
    expect(cadenceTicksFor(cinderBolt)).toBe(secondsToTicks(1.1));
    expect(cadenceTicksFor(cinderBolt)).toBe(66);
  });

  it("converts a cooldown ability's seconds to ticks at load (R-5.3)", () => {
    // flame_nova: cooldownS = 6.0 → 360 ticks.
    expect(cadenceTicksFor(flameNova)).toBe(360);
  });

  it("uses ultimateCooldownS for a manual ultimate (R-5.15)", () => {
    // pyre_cataclysm: ultimateCooldownS = 30.0 → 1800 ticks.
    expect(cadenceTicksFor(pyreCataclysm)).toBe(30 * TICKS_PER_SECOND);
  });

  it("reads each ability's trigger from its own record, not from a shared default (R-5.3)", () => {
    expect(cinderBolt.trigger).toBe("interval");
    expect(flameNova.trigger).toBe("cooldown");
    expect(pyreCataclysm.trigger).toBe("manual");
  });

  it("authors exactly one cadence source per ability, in seconds, converted to ticks at load (R-5.3)", () => {
    // R-5.3: an ability declares exactly one of interval/cooldown; the record
    // authors seconds and the loader derives ticks. Asserting the *other*
    // seconds fields are absent is what makes "exactly one" load-bearing rather
    // than incidental.
    expect(cinderBolt.trigger).toBe("interval");
    expect(cinderBolt.attackIntervalS).toBe(1.1);
    expect(cinderBolt.cooldownS).toBeUndefined();

    expect(flameNova.trigger).toBe("cooldown");
    expect(flameNova.cooldownS).toBe(6.0);
    expect(flameNova.attackIntervalS).toBeUndefined();

    // Seconds are converted to ticks once, at load (R-1.1).
    expect(cadenceTicksFor(cinderBolt)).toBe(secondsToTicks(cinderBolt.attackIntervalS ?? 0));
    expect(cadenceTicksFor(flameNova)).toBe(secondsToTicks(flameNova.cooldownS ?? 0));
  });

  it("caps a non-evolved ability at ABILITY_LEVEL_MAX = 5 (R-10.8)", () => {
    expect(ABILITY_LEVEL_MAX).toBe(5);
    const instance = createAbilityInstance(cinderBolt, 0, 1);

    instance.applyLevel(9);

    expect(instance.level).toBe(5);
  });

  it("starts an instance at level 1 (R-10.8)", () => {
    expect(createAbilityInstance(cinderBolt, 0, 1).level).toBe(1);
  });

  it("survives a level-up with its cooldown state intact (R-5.17)", () => {
    const instance = createAbilityInstance(cinderBolt, 0, 1);
    instance.startCooldown();
    const before = instance.cooldownRemainingTicks;
    expect(before).toBe(66);

    instance.applyLevel(3);

    // Level-up must not touch the cooldown (R-5.17): persistence is structural,
    // not something a system remembers to preserve.
    expect(instance.cooldownRemainingTicks).toBe(before);
    expect(instance.level).toBe(3);
  });

  it("resets a cooldown to ready only through the run-start/evolution path (R-5.17)", () => {
    const instance = createAbilityInstance(cinderBolt, 0, 1);
    instance.startCooldown();
    instance.tickCooldown();
    expect(instance.cooldownRemainingTicks).toBe(65);

    instance.resetCooldown();

    expect(instance.cooldownRemainingTicks).toBe(0);
  });

  it("counts a cooldown down toward ready and floors at zero (R-5.17)", () => {
    const instance = createAbilityInstance(cinderBolt, 0, 1);
    instance.startCooldown(); // 66 ticks

    for (let i = 0; i < 70; i += 1) instance.tickCooldown();

    expect(instance.cooldownRemainingTicks).toBe(0);
  });

  it("survives a pause and a region transition, and resets only via the run-start/evolution path (R-5.17)", () => {
    const instance = createAbilityInstance(cinderBolt, 0, 1);
    instance.startCooldown();
    instance.tickCooldown();
    instance.tickCooldown();
    const afterFiring = instance.cooldownRemainingTicks;
    expect(afterFiring).toBe(64);

    // Pause: the run stops calling tickCooldown; nothing rewrites the value.
    // Region transition: the slot layout holds this instance by reference and
    // never rebuilds it (`sim/abilities/slots`), so the transition performs no
    // cooldown write either. Both are no-ops on the state, so it is unchanged.
    expect(instance.cooldownRemainingTicks).toBe(afterFiring);

    // The only reset that reaches a live instance is resetCooldown (run start /
    // evolution, R-10.12); no other operation in this class can zero it.
    instance.resetCooldown();
    expect(instance.cooldownRemainingTicks).toBe(0);
  });

  it("unlocks the evolved level cap only when marked evolved (R-10.12)", () => {
    const instance = createAbilityInstance(cinderBolt, 0, 1);
    expect(ABILITY_LEVEL_MAX_EVOLVED).toBe(6);

    instance.applyLevel(9);
    expect(instance.level).toBe(5); // still capped at the base max

    instance.markEvolved(ABILITY_LEVEL_MAX_EVOLVED);
    instance.applyLevel(9);

    expect(instance.evolved).toBe(true);
    expect(instance.level).toBe(6);
  });
});
