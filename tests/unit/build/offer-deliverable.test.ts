import { describe, expect, it } from "vitest";
import {
  ABILITY_DEFS,
  abilityDefsById,
  cinderBolt,
  pyreCataclysm,
  type AbilityDef,
} from "@/content/abilities";
import { EVOLUTION_DEFS, evolutionsById } from "@/content/evolutions";
import { UPGRADE_DEFS, upgradesById, type UpgradeDef } from "@/content/upgrades";
import { createRngStreams } from "@/core/rng";
import {
  PRODUCTION_BEHAVIOR_TABLE,
  createStartingLoadout,
  deliveryKindIsImplemented,
  lowestFreeActiveSlot,
  strategyYieldsTarget,
} from "@/sim/abilities";
import { CATEGORY_TAKES_ACTIVE_SLOT } from "@/core/content-enums";
import {
  CHOICE_COUNT,
  appliedCountOf,
  applyUpgrade,
  createUpgradeApplicationState,
  eligiblePool,
  generateOffers,
  isEligible,
  upgradeIsDeliverable,
  type OfferInput,
} from "@/sim/upgrades";

/**
 * `AGENTS.md` §5 (no fake functionality), `R-9.9`/`R-9.11`/`R-19.9`: an offer
 * never holds an upgrade whose ability has no behaviour implementation, because
 * picking it would make the behaviour table throw and freeze the run.
 */

const ABILITIES = abilityDefsById(ABILITY_DEFS);
const EVOLUTIONS = evolutionsById(EVOLUTION_DEFS);
const BY_ID = upgradesById(UPGRADE_DEFS);

/** The abilities an upgrade grants, raises or evolves into (output with overrides). */
function abilitiesTouchedBy(def: UpgradeDef): AbilityDef[] {
  const out: AbilityDef[] = [];
  for (const effect of def.effects) {
    if (effect.kind === "grantAbility" || effect.kind === "abilityUpgrade") {
      out.push(ABILITIES.get(effect.abilityId)!);
    } else if (effect.kind === "evolution") {
      const evo = EVOLUTIONS.get(effect.evolutionId)!;
      const output = ABILITIES.get(evo.recipe.outputAbilityDefId)!;
      out.push({ ...output, ...evo.overrides });
    }
  }
  return out;
}

/** A table row is a real factory iff it is a function and the kind is listed implemented. */
function rowThrows(kind: AbilityDef["deliveryKind"]): boolean {
  return typeof PRODUCTION_BEHAVIOR_TABLE[kind] !== "function" || !deliveryKindIsImplemented(kind);
}

/** An ability fires iff its table row does not throw and its strategy resolves a target. */
function abilityCannotFire(a: AbilityDef): boolean {
  return rowThrows(a.deliveryKind) || !strategyYieldsTarget(a.targetStrategy);
}

function inputOf(
  slots: ReturnType<typeof createStartingLoadout>,
  appliedCounts: OfferInput["appliedCounts"],
  level: number,
  source: "level" | "round",
): OfferInput {
  const owned = [...slots.active, ...slots.passive, slots.ultimate].flatMap((i) =>
    i === null ? [] : [{ id: i.defId, level: i.level }],
  );
  return {
    source,
    creatureTags: ["any"],
    ownedAbilities: owned,
    activeSlotsFull: slots.active.every((s) => s !== null),
    passiveSlotsFull: slots.passive.every((s) => s !== null),
    appliedCounts,
    banished: [],
    playerLevel: level,
    fortune: 0,
  };
}

describe("offer pool excludes upgrades whose delivery kind is unimplemented (AGENTS.md §5, R-9.9)", () => {
  it("every shipped ability upgrade is deliverable now that every delivery kind is implemented (the filter still reads the table)", () => {
    const blocked = UPGRADE_DEFS.filter((d) => !upgradeIsDeliverable(d));
    expect(blocked.map((d) => d.id)).toEqual([]);
    expect(upgradeIsDeliverable(BY_ID.get("up_new_stone_eruption")!)).toBe(true);
    expect(upgradeIsDeliverable(BY_ID.get("up_evo_inferno_maelstrom")!)).toBe(true);
    expect(upgradeIsDeliverable(BY_ID.get("up_new_frost_shard")!)).toBe(true);
    expect(UPGRADE_DEFS.some((d) => d.category === "Attribute" && upgradeIsDeliverable(d))).toBe(
      true,
    );
  });

  it("the deliverable predicate agrees with the behaviour table for every upgrade", () => {
    for (const def of UPGRADE_DEFS) {
      const fires = abilitiesTouchedBy(def).every((a) => !abilityCannotFire(a));
      expect(upgradeIsDeliverable(def), def.id).toBe(fires);
      expect(
        abilitiesTouchedBy(def).every(
          (a) =>
            deliveryKindIsImplemented(a.deliveryKind) && strategyYieldsTarget(a.targetStrategy),
        ),
        def.id,
      ).toBe(fires);
    }
  });

  it("every offerable candidate over a long seeded run applies without a throw, for level and round screens", () => {
    for (let seed = 1; seed <= 12; seed += 1) {
      const rng = createRngStreams(seed).STREAM_CHOICE;
      const slots = createStartingLoadout(cinderBolt, pyreCataclysm, null);
      const state = createUpgradeApplicationState({
        slots,
        baseMaxHealth: 100,
        emit: () => {},
        abilityDef: (id) => ABILITIES.get(id),
        evolutionDef: (id) => EVOLUTIONS.get(id),
      });
      let selection = 1;
      for (let level = 1; level <= 60; level += 1) {
        for (const source of ["level", "round"] as const) {
          const input = inputOf(slots, state.appliedCounts, level, source);
          const pool = eligiblePool(input, []);
          for (const def of pool) {
            for (const ability of abilitiesTouchedBy(def)) {
              expect(abilityCannotFire(ability), `${def.id} seed ${seed}`).toBe(false);
            }
          }
          const result = generateOffers(input, rng, { ownedTags: new Set() });
          expect(result.offers.length).toBe(CHOICE_COUNT);
          expect(result.unfilled).toBe(0);
          for (const offer of result.offers) {
            for (const ability of abilitiesTouchedBy(offer)) {
              expect(abilityCannotFire(ability), `${offer.id} seed ${seed}`).toBe(false);
            }
          }
          if (source === "level") {
            const pick = result.offers[(level + seed) % result.offers.length]!;
            // R-10.9: a new ability taken with every active slot full replaces slot 1..3.
            const full =
              CATEGORY_TAKES_ACTIVE_SLOT[pick.category] && lowestFreeActiveSlot(slots) < 0;
            applyUpgrade(
              state,
              pick,
              full
                ? { upgradeDefId: pick.id, selectionId: selection++, replaceSlot: 1 + (level % 3) }
                : { upgradeDefId: pick.id, selectionId: selection++ },
            );
            expect(appliedCountOf(state, pick.id)).toBeGreaterThan(0);
          }
        }
        for (const instance of [...slots.active, ...slots.passive]) {
          if (instance === null) continue;
          expect(abilityCannotFire(ABILITIES.get(instance.defId)!), instance.defId).toBe(false);
        }
      }
    }
  });

  it("the ground-zone NewAbility is offered, for both sources", () => {
    const slots = createStartingLoadout(cinderBolt, pyreCataclysm, null);
    for (const source of ["level", "round"] as const) {
      const pool = eligiblePool(inputOf(slots, [], 10, source), []);
      expect(pool.some((d) => d.id === "up_new_stone_eruption")).toBe(true);
      expect(pool.some((d) => d.id === "up_new_frost_shard")).toBe(true);
    }
  });

  it("a self_centered ability resolves (R-5.6: origin = the caster) and is deliverable", () => {
    expect(strategyYieldsTarget("self_centered")).toBe(true);
    expect(strategyYieldsTarget("nearest")).toBe(true);
    expect(upgradeIsDeliverable(BY_ID.get("up_new_flame_nova")!)).toBe(true);
  });

  it("R-10.12: an evolution Special is ineligible until its recipe is armed, and eligible once it is", () => {
    const special = BY_ID.get("up_evo_inferno_maelstrom")!;
    const slots = createStartingLoadout(cinderBolt, pyreCataclysm, null);
    // Tick 0: no ingredient level, no passive.
    expect(isEligible(special, inputOf(slots, [], 1, "level"))).toBe(false);
    expect(isEligible(special, inputOf(slots, [], 1, "round"))).toBe(false);

    const base = inputOf(slots, [{ id: "flame_core", count: 1 }], 10, "level");
    // The passive alone is not enough.
    expect(isEligible(special, base)).toBe(false);
    // Ingredient at its minLevel alone is not enough.
    const ingredientOnly = {
      ...inputOf(slots, [], 10, "level"),
      ownedAbilities: [{ id: "cinder_bolt", level: 5 }],
    };
    expect(isEligible(special, ingredientOnly)).toBe(false);
    // Both together arm it.
    const armed = { ...base, ownedAbilities: [{ id: "cinder_bolt", level: 5 }] };
    expect(isEligible(special, armed)).toBe(true);
    // One level short does not.
    const short = { ...base, ownedAbilities: [{ id: "cinder_bolt", level: 4 }] };
    expect(isEligible(special, short)).toBe(false);
  });

  it("the evolution Special never appears in 300 seeded round offers from a fresh build (R-10.12)", () => {
    const slots = createStartingLoadout(cinderBolt, pyreCataclysm, null);
    let seen = 0;
    for (let seed = 1; seed <= 300; seed += 1) {
      const result = generateOffers(
        inputOf(slots, [], 1, "round"),
        createRngStreams(seed).STREAM_CHOICE,
        {
          ownedTags: new Set(),
        },
      );
      if (result.drawn.includes("up_evo_inferno_maelstrom")) seen += 1;
    }
    expect(seen).toBe(0);
  });
});
