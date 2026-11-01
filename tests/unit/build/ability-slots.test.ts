import { describe, expect, it } from "vitest";
import { cinderBolt, pyreCataclysm } from "@/content/abilities";
import {
  assignActiveSlot,
  assignPassiveSlot,
  createAbilityInstance,
  createStartingLoadout,
  isStartingSlot,
  PASSIVE_SLOT,
  ULTIMATE_SLOT,
} from "@/sim/abilities";

/**
 * The slot layout and the run's starting loadout (`R-5.1`, `R-5.2`; `04` §5.3).
 * Every assertion names its rule ID in the `it("…")` string, because coverage is
 * measured by test name, whole-token (`15` §5 M3).
 */
describe("sim/abilities slots", () => {
  it("grants SLOTS_ACTIVE_MAX=4 active, SLOTS_PASSIVE_MAX=6 passive and 1 ultimate slot (R-5.1)", () => {
    const slots = createStartingLoadout(cinderBolt, pyreCataclysm);

    expect(slots.active).toHaveLength(4);
    expect(slots.passive).toHaveLength(6);
    expect(slots.ultimate).not.toBeNull();
  });

  it("pins the starting ability in active slot 0 and reports it unremovable (R-5.1)", () => {
    const slots = createStartingLoadout(cinderBolt, pyreCataclysm);

    expect(slots.active[0]?.defId).toBe("cinder_bolt");
    expect(isStartingSlot(0)).toBe(true);
    expect(isStartingSlot(1)).toBe(false);
  });

  it("fills the lowest free active slot, never slot 0, on a new ability (R-10.9)", () => {
    const slots = createStartingLoadout(cinderBolt, pyreCataclysm);
    const extra = createAbilityInstance(cinderBolt, 0, 1);

    const first = assignActiveSlot(slots, extra);
    const second = assignActiveSlot(slots, createAbilityInstance(cinderBolt, 0, 1));

    expect(first).toBe(1);
    expect(second).toBe(2);
    // Slot 0 is untouched: the starting ability is still there (R-5.1).
    expect(slots.active[0]?.defId).toBe("cinder_bolt");
  });

  it("returns -1 when all active slots are full, so the offer is skipped (R-10.9)", () => {
    const slots = createStartingLoadout(cinderBolt, pyreCataclysm);
    for (let i = 0; i < 3; i += 1) {
      assignActiveSlot(slots, createAbilityInstance(cinderBolt, 0, 1));
    }

    expect(assignActiveSlot(slots, createAbilityInstance(cinderBolt, 0, 1))).toBe(-1);
  });

  it("fills the lowest free passive slot (R-10.9)", () => {
    // The run's starting passive occupies passive slot 0 (R-5.2), so the first
    // free passive slot is index 1.
    const slots = createStartingLoadout(cinderBolt, pyreCataclysm, cinderBolt);

    expect(slots.passive[0]?.defId).toBe("cinder_bolt");
    expect(assignPassiveSlot(slots, createAbilityInstance(cinderBolt, PASSIVE_SLOT, 1))).toBe(1);
  });

  it("starts a run with the starting ability at level 1, the passive active and the ultimate ready (R-5.2)", () => {
    const startingInstance = createAbilityInstance(cinderBolt, 0, 1);
    const slots = createStartingLoadout(cinderBolt, pyreCataclysm, cinderBolt);

    expect(slots.active[0]?.level).toBe(1);
    expect(slots.passive[0]?.defId).toBe("cinder_bolt");
    expect(slots.passive[0]?.slotIndex).toBe(PASSIVE_SLOT);
    expect(slots.ultimate?.defId).toBe("pyre_cataclysm");
    expect(slots.ultimate?.slotIndex).toBe(ULTIMATE_SLOT);
    // The ultimate is available from run start with cooldown ready (R-5.2).
    expect(slots.ultimate?.cooldownRemainingTicks).toBe(0);
    expect(startingInstance.cooldownRemainingTicks).toBe(0);
  });
});
