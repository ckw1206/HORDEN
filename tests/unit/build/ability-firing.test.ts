import { describe, expect, it } from "vitest";
import { cinderBolt, flameNova, frostShard, pyreCataclysm, tideLance } from "@/content/abilities";
import {
  compareBySlotThenDefId,
  createAbilityInstance,
  isTriggerReady,
  multiHitTickOffsets,
  orderActiveInstances,
  planFires,
  PASSIVE_SLOT,
  tickAbilityCooldowns,
  ULTIMATE_SLOT,
  type AbilitySlots,
} from "@/sim/abilities";

/**
 * The ability firing path (`R-5.3`, `R-5.4`, `R-5.5`, `R-5.12`; `04` §4.3/§5).
 * The decision logic is pure, so every case here drives it directly and none
 * needs a whole sim. Every test names its rule ID in the `it("…")` string,
 * whole-token (`15` §5 M3).
 */

/** A slots layout from an explicit list of active instances (test-only builder). */
function slotsOf(...instances: (ReturnType<typeof createAbilityInstance> | null)[]): AbilitySlots {
  return { active: instances, passive: [], ultimate: null };
}

describe("sim/abilities firing — R-5.3 interval vs cooldown triggers", () => {
  it("R-5.3: an interval ability fires once its attack interval elapses while a target exists", () => {
    // cinder_bolt: interval, 1.10 s → 66 ticks.
    const instance = createAbilityInstance(cinderBolt, 0, 1);
    const slots = slotsOf(instance);

    // Ready at load (R-5.2) and a target exists → fires.
    expect(isTriggerReady(instance, true)).toBe(true);

    instance.startCooldown(); // the fire anchored 66 ticks
    expect(instance.cooldownRemainingTicks).toBe(66);
    // Not yet elapsed → not ready, even with a target.
    expect(isTriggerReady(instance, true)).toBe(false);

    for (let i = 0; i < 66; i += 1) instance.tickCooldown();
    expect(isTriggerReady(instance, true)).toBe(true);
    // The same instance with no target is not ready (R-5.3: "while a valid
    // target exists").
    expect(isTriggerReady(instance, false)).toBe(false);
    expect(planFires(slots, () => true).length).toBe(1);
  });

  it("R-5.3: a cooldown ability fires only after its cooldownS elapses", () => {
    // flame_nova: cooldown 6.0 s → 360 ticks.
    const instance = createAbilityInstance(flameNova, 1, 1);
    const slots = slotsOf(null, instance);

    expect(isTriggerReady(instance, true)).toBe(true);
    instance.startCooldown();
    expect(instance.cooldownRemainingTicks).toBe(360);

    // One tick short of the cooldown: not ready.
    for (let i = 0; i < 359; i += 1) instance.tickCooldown();
    expect(isTriggerReady(instance, true)).toBe(false);

    instance.tickCooldown();
    expect(instance.cooldownRemainingTicks).toBe(0);
    expect(planFires(slots, () => true).length).toBe(1);
  });

  it("R-5.3: the manual ultimate never fires from the automatic path (R-5.15)", () => {
    const ultimate = createAbilityInstance(pyreCataclysm, ULTIMATE_SLOT, 1);
    // It is not an active instance, so it is never in a fire plan; and its
    // readiness is false regardless of anchor or target.
    expect(isTriggerReady(ultimate, true)).toBe(false);
    expect(ultimate.firesAutomatically).toBe(false);
  });

  it("R-5.3: an interval ability does not fire with no valid target even when elapsed", () => {
    const instance = createAbilityInstance(tideLance, 0, 1);
    // Elapsed and waiting (cooldown floored at 0) but no target.
    expect(instance.cooldownRemainingTicks).toBe(0);
    expect(isTriggerReady(instance, false)).toBe(false);
    expect(planFires(slotsOf(instance), () => false)).toEqual([]);
  });
});

describe("sim/abilities firing — R-5.4 no global cooldown", () => {
  it("R-5.4: two ready abilities both fire on the same tick (no global cooldown)", () => {
    const a = createAbilityInstance(cinderBolt, 0, 1);
    const b = createAbilityInstance(tideLance, 1, 1);
    // Both anchored from a previous fire and both elapsed.
    a.startCooldown();
    b.startCooldown();
    for (let i = 0; i < 66; i += 1) a.tickCooldown();
    for (let i = 0; i < 75; i += 1) b.tickCooldown(); // tide_lance is 1.25 s = 75

    const firing = planFires(slotsOf(a, b), () => true);

    // Both on the SAME tick — R-5.4 forbids a global cooldown serialising them.
    expect(firing.map((i) => i.defId)).toEqual(["cinder_bolt", "tide_lance"]);
    expect(firing).toHaveLength(2);
  });
});

describe("sim/abilities firing — R-5.5 fire ordering", () => {
  it("R-5.5: several ready abilities resolve ascending slotIndex then ascending defId", () => {
    // Four ready abilities; two of them share slotIndex 1 to force the defId
    // tie-break. `zzz_def` must sort AFTER `aaa_def` inside the same slot.
    const slot0 = createAbilityInstance(cinderBolt, 0, 1);
    const slot1b = createAbilityInstance(tideLance, 1, 1); // defId "tide_lance"
    const slot1a = createAbilityInstance(frostShard, 1, 1); // defId "frost_shard"
    const slot2 = createAbilityInstance(flameNova, 2, 1);

    const firing = planFires(slotsOf(slot0, slot1b, slot1a, slot2), () => true);

    // Slot 0 first; within slot 1, "frost_shard" < "tide_lance"; then slot 2.
    expect(firing.map((i) => `${i.slotIndex}:${i.defId}`)).toEqual([
      "0:cinder_bolt",
      "1:frost_shard",
      "1:tide_lance",
      "2:flame_nova",
    ]);
  });

  it("R-5.5: the comparator breaks a slot tie by defId, not by insertion order", () => {
    const later = createAbilityInstance(tideLance, 1, 1);
    const earlier = createAbilityInstance(cinderBolt, 1, 1);

    // Insertion order reversed relative to the required order: the comparator
    // must decide by defId ("cinder_bolt" < "tide_lance"), not by array order.
    expect(compareBySlotThenDefId(earlier, later)).toBeLessThan(0);
    expect(compareBySlotThenDefId(later, earlier)).toBeGreaterThan(0);
  });

  it("R-5.5: orderActiveInstances sorts by slotIndex ascending regardless of slot population order", () => {
    const low = createAbilityInstance(cinderBolt, 0, 1);
    const high = createAbilityInstance(tideLance, 3, 1);
    const mid = createAbilityInstance(frostShard, 2, 1);

    // Populated high-slot-first with a hole, to prove the order comes from the
    // slotIndex key and not from array position.
    const ordered = orderActiveInstances({
      active: [low, high, null, mid],
      passive: [],
      ultimate: null,
    });

    expect(ordered.map((i) => i.slotIndex)).toEqual([0, 2, 3]);
  });

  it("R-5.5: a passive instance (-1) is never part of the automatic fire plan", () => {
    const passive = createAbilityInstance(cinderBolt, PASSIVE_SLOT, 1);
    const slots: AbilitySlots = { active: [null], passive: [passive], ultimate: null };

    expect(planFires(slots, () => true)).toEqual([]);
  });
});

describe("sim/abilities firing — R-5.12 multi-hit", () => {
  it("R-5.12: ticks: n yields exactly n instances, spaced by multiHitIntervalS", () => {
    // pyre_cataclysm declares multiHitTicks = 3, multiHitIntervalS = 0.4 s.
    expect(pyreCataclysm.multiHitTicks).toBe(3);
    expect(pyreCataclysm.multiHitIntervalS).toBe(0.4);

    const offsets = multiHitTickOffsets(pyreCataclysm);

    expect(offsets).toHaveLength(3);
    // Spacing is multiHitIntervalS in ticks: 0.4 s × 60 = 24 ticks.
    expect(offsets).toEqual([0, 24, 48]);
  });

  it("R-5.12: a single-hit ability (ticks: 1) yields exactly one offset at tick zero", () => {
    expect(cinderBolt.multiHitTicks).toBe(1);

    expect(multiHitTickOffsets(cinderBolt)).toEqual([0]);
  });

  it("R-5.12: offsets are ascending tick indices, the order the rule fixes", () => {
    const offsets = multiHitTickOffsets(pyreCataclysm);
    for (let i = 1; i < offsets.length; i += 1) {
      expect(offsets[i]!).toBeGreaterThan(offsets[i - 1]!);
    }
  });
});

describe("sim/abilities firing — R-14.3 cooldown phase gate", () => {
  /** The one predicate the sim owns; passed in, never re-derived here. */
  const advances = (phase: string): boolean => phase === "RUN_ACTIVE" || phase === "BOSS_INTRO";

  it("R-14.3: cooldowns tick down only in RUN_ACTIVE or BOSS_INTRO", () => {
    const runActive = createAbilityInstance(cinderBolt, 0, 1);
    runActive.startCooldown();

    tickAbilityCooldowns(slotsOf(runActive), "RUN_ACTIVE", advances);
    expect(runActive.cooldownRemainingTicks).toBe(65);

    tickAbilityCooldowns(slotsOf(runActive), "BOSS_INTRO", advances);
    expect(runActive.cooldownRemainingTicks).toBe(64);

    for (const phase of ["PAUSED", "LEVEL_UP", "REGION_TRANSITION", "RUN_RESULTS", "BOOTSTRAP"]) {
      tickAbilityCooldowns(slotsOf(runActive), phase as never, advances);
    }
    // Not one tick advanced in a non-advancing phase.
    expect(runActive.cooldownRemainingTicks).toBe(64);
  });
});
