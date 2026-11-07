import { describe, expect, it } from "vitest";
import { cinderBolt, tideLance } from "@/content/abilities";
import {
  newFrostShard,
  attrCrit,
  attrDamage,
  attrMaxHealth,
  abilityUpgradeCinderBolt,
  ATTRIBUTE_LEVEL_MAX,
} from "@/content/upgrades";
import { createStartingLoadout } from "@/sim/abilities";
import type { AbilitySlots } from "@/sim/abilities";
import {
  appliedCountOf,
  applyUpgrade,
  createUpgradeApplicationState,
  type UpgradeApplicationState,
  type UpgradeChoice,
} from "@/sim/upgrades";
import type { GameEvent } from "@/core/events";

/**
 * `R-10.11` — `applyUpgrade`: mutate the relevant slot/stat, emit
 * `UpgradeApplied`, recompute derived stats, and be idempotent-guarded by the
 * per-run applied-count map. `R-10.7`: the effect applies atomically.
 *
 * `14` §"Upgrade application and evolution" fixes the guard's observable:
 * *"Applying the same selection twice increments the run applied-count once."*
 * The guard is therefore keyed on the selection, not the def id — a repeatable
 * upgrade (R-10.6 `belowLevelCap`, R-10.8) stacks through distinct selections.
 *
 * Every `it("…")` names its rule ID, whole-token (`15` §5 M3).
 */

function makeState(overrides: Partial<UpgradeApplicationState> = {}): {
  state: UpgradeApplicationState;
  events: GameEvent[];
} {
  const events: GameEvent[] = [];
  const slots: AbilitySlots = createStartingLoadout(cinderBolt, null, null);
  const state = createUpgradeApplicationState({
    slots,
    baseMaxHealth: 100,
    emit: (e) => events.push(e),
    abilityDef: (id) =>
      id === "cinder_bolt" ? cinderBolt : id === "tide_lance" ? tideLance : undefined,
    ...overrides,
  });
  return { state, events };
}

let nextSelectionId = 1;
function choice(upgradeDefId: string): UpgradeChoice {
  return { upgradeDefId, selectionId: nextSelectionId++ };
}

describe("sim/upgrades applyUpgrade", () => {
  it("R-10.11: an Attribute upgrade adds its modifier and recomputes the derived stat", () => {
    const { state } = makeState();
    applyUpgrade(state, attrMaxHealth, choice(attrMaxHealth.id));
    expect(state.modifiers).toHaveLength(1);
    // +8% max health on a base of 100 -> 108, recomputed (R-10.11).
    expect(state.statBlock.maxHealth).toBeCloseTo(108);
  });

  it("R-10.11: emits UpgradeApplied with the def id, new level and category", () => {
    const { state, events } = makeState();
    applyUpgrade(state, attrDamage, choice(attrDamage.id));
    const applied = events.find((e) => e.kind === "UpgradeApplied");
    expect(applied).toBeDefined();
    expect(applied).toMatchObject({
      kind: "UpgradeApplied",
      upgradeDefId: "up_attr_damage",
      newLevel: 1,
      category: "Attribute",
    });
  });

  it("R-10.11: application is idempotent — applying the same selection twice increments applied-count once", () => {
    const { state } = makeState();
    const c = choice(attrMaxHealth.id);
    applyUpgrade(state, attrMaxHealth, c);
    applyUpgrade(state, attrMaxHealth, c); // same selection, second path
    expect(state.modifiers).toHaveLength(1);
    expect(state.statBlock.maxHealth).toBeCloseTo(108);
    expect(appliedCountOf(state, attrMaxHealth.id)).toBe(1);
  });

  it("R-10.6/R-10.8: a repeatable upgrade stacks through distinct selections", () => {
    const { state } = makeState();
    applyUpgrade(state, attrMaxHealth, choice(attrMaxHealth.id));
    applyUpgrade(state, attrMaxHealth, choice(attrMaxHealth.id));
    // Two distinct selections -> two applications, within the R-10.8 cap.
    expect(appliedCountOf(state, attrMaxHealth.id)).toBe(2);
    expect(state.statBlock.maxHealth).toBeCloseTo(100 * 1.16);
  });

  it("R-10.11: an AbilityUpgrade raises the owned ability's level, consuming no slot", () => {
    const { state } = makeState();
    const before = state.slots.active[0];
    applyUpgrade(state, abilityUpgradeCinderBolt, choice(abilityUpgradeCinderBolt.id));
    expect(state.slots.active[0]).toBe(before); // same instance (R-5.17)
    expect(state.slots.active[0]?.level).toBe(2);
  });

  it("R-10.7: a stat effect recomputes derived stats before any later damage resolution", () => {
    const { state } = makeState();
    applyUpgrade(state, attrCrit, choice(attrCrit.id));
    // critChance recomputed immediately (+3% flat), so the next damage the
    // pipeline resolves reads the new block, not a stale one.
    expect(state.statBlock.critChance).toBeCloseTo(0.03);
  });

  it("R-10.8: a def already at its authored cap cannot be applied again", () => {
    const { state, events } = makeState();
    // Drive the def to its cap through distinct selections (R-10.6: a repeatable
    // upgrade stacks through distinct selection ids). This reaches the guard via
    // the mutation path directly, not through the offer generator (which filters
    // ineligible defs and would mask the guard).
    for (let i = 0; i < ATTRIBUTE_LEVEL_MAX; i += 1) {
      applyUpgrade(state, attrMaxHealth, choice(attrMaxHealth.id));
    }
    expect(appliedCountOf(state, attrMaxHealth.id)).toBe(ATTRIBUTE_LEVEL_MAX);
    expect(attrMaxHealth.maxLevel).toBe(ATTRIBUTE_LEVEL_MAX); // precondition: we are at the cap

    const modifiersAtCap = state.modifiers.length;
    const eventsAtCap = events.filter((e) => e.kind === "UpgradeApplied").length;

    // A distinct selection for the same capped def: the R-10.8 guard rejects it.
    applyUpgrade(state, attrMaxHealth, choice(attrMaxHealth.id));

    expect(appliedCountOf(state, attrMaxHealth.id)).toBe(ATTRIBUTE_LEVEL_MAX);
    expect(state.modifiers).toHaveLength(modifiersAtCap);
    expect(events.filter((e) => e.kind === "UpgradeApplied")).toHaveLength(eventsAtCap);
  });

  it("R-10.9: a granted ability's slotIndex is the slot it occupies, so the bar, fire order and Target row see distinct slots", () => {
    const frost = { ...tideLance, id: "frost_shard" as typeof tideLance.id };
    const { state } = makeState({
      abilityDef: (id) =>
        id === "cinder_bolt"
          ? cinderBolt
          : id === "tide_lance"
            ? tideLance
            : id === "frost_shard"
              ? frost
              : undefined,
    });
    applyUpgrade(state, abilityUpgradeCinderBolt, choice(abilityUpgradeCinderBolt.id));
    applyUpgrade(
      state,
      { ...newFrostShard, effects: [{ kind: "grantAbility", abilityId: "tide_lance" as never }] },
      choice(newFrostShard.id),
    );
    applyUpgrade(
      state,
      {
        ...newFrostShard,
        id: "up_new_two" as never,
        effects: [{ kind: "grantAbility", abilityId: "frost_shard" as never }],
      },
      choice("up_new_two"),
    );
    const active = state.slots.active;
    expect(active[1]?.defId).toBe("tide_lance");
    expect(active[1]?.slotIndex).toBe(1);
    expect(active[2]?.defId).toBe("frost_shard");
    expect(active[2]?.slotIndex).toBe(2);
  });
});
