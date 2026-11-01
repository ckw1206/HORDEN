import { describe, expect, it } from "vitest";
import type { AbilityDef } from "@/content/abilities";
import { cinderBolt } from "@/content/abilities";
import { evoInfernoMaelstrom, type EvolutionDef } from "@/content/evolutions";
import type { EvolutionBuild } from "@/sim/upgrades";
import { applyEvolution, armedEvolutions, isEvolutionEligible } from "@/sim/upgrades";
import { AbilityInstance, createAbilityInstance, createStartingLoadout } from "@/sim/abilities";
import { applyUpgrade, createUpgradeApplicationState } from "@/sim/upgrades";
import { evoInfernoMaelstromUpgrade } from "@/content/upgrades";
import type { GameEvent } from "@/core/events";

/**
 * `R-10.12` evolution resolution — eligibility, arming and apply. Every
 * `it("…")` names its rule ID whole-token (`15` §5 M3).
 *
 * The **rejection** cases are here because a predicate that always returns
 * `true` passes every positive test (`AGENTS.md` §6, the brief's trap 5): an
 * evolution must be ineligible when an ingredient is one level short, when a
 * required passive is missing, and when nothing is owned.
 */

const defsById = new Map<string, AbilityDef>([
  [cinderBolt.id, cinderBolt],
  ["inferno_maelstrom", { ...cinderBolt, id: "inferno_maelstrom" as AbilityDef["id"] }],
]);
const abilityDef = (id: string): AbilityDef | undefined => defsById.get(id);

function build(abilities: [string, number][], passives: string[] = ["flame_core"]): EvolutionBuild {
  return {
    ownedAbilities: abilities.map(([id, level]) => ({ id, level })),
    ownedPassives: passives,
  };
}

describe("R-10.12 evolution eligibility", () => {
  it("R-10.12: armed when the ingredient is at its minLevel and the passive is owned", () => {
    const build5 = build([["cinder_bolt", 5]]);
    expect(isEvolutionEligible(evoInfernoMaelstrom, build5)).toBe(true);
  });

  it("R-10.12: armed above minLevel too", () => {
    expect(isEvolutionEligible(evoInfernoMaelstrom, build([["cinder_bolt", 6]]))).toBe(true);
  });

  it("R-10.12: ineligible when the ingredient is one level short of minLevel", () => {
    expect(isEvolutionEligible(evoInfernoMaelstrom, build([["cinder_bolt", 4]]))).toBe(false);
  });

  it("R-10.12: ineligible when a required passive is missing", () => {
    expect(isEvolutionEligible(evoInfernoMaelstrom, build([["cinder_bolt", 5]], []))).toBe(false);
  });

  it("R-10.12: ineligible when nothing is owned", () => {
    expect(isEvolutionEligible(evoInfernoMaelstrom, build([], []))).toBe(false);
  });

  it("R-10.12: arming order is descending priority then ascending id", () => {
    const low: EvolutionDef = { ...evoInfernoMaelstrom, id: "evo_a", priority: 0 };
    const high: EvolutionDef = { ...evoInfernoMaelstrom, id: "evo_b", priority: 5 };
    const armed = armedEvolutions([low, high], build([["cinder_bolt", 5]]));
    expect(armed.map((e) => e.id)).toEqual(["evo_b", "evo_a"]);
  });
});

describe("R-10.12 evolution apply", () => {
  it("R-10.12: consumes the ingredient and places the recipe's output in its slot", () => {
    const slots = createStartingLoadout(cinderBolt, null);
    // Put cinder_bolt in an active slot 1 so the starting slot 0 stays pinned.
    (slots.active as (AbilityInstance | null)[])[1] = createAbilityInstance(cinderBolt, 1, 5);

    const output = applyEvolution(slots, evoInfernoMaelstrom, abilityDef);

    expect(output?.defId).toBe(evoInfernoMaelstrom.recipe.outputAbilityDefId);
    // The starting slot 0 is never consumed (R-5.1).
    expect(slots.active[0]?.defId).toBe("cinder_bolt");
    expect(slots.active[1]?.defId).toBe(evoInfernoMaelstrom.recipe.outputAbilityDefId);
  });

  it("R-10.12: places the output at the recipe's outputStartLevel", () => {
    const slots = createStartingLoadout(cinderBolt, null);
    const output = applyEvolution(
      slots,
      { ...evoInfernoMaelstrom, outputStartLevel: 2 },
      abilityDef,
    );
    expect(output?.level).toBe(2);
  });

  it("R-10.8: an evolved output's cap is the evolved cap of 6, not the base 5", () => {
    const slots = createStartingLoadout(cinderBolt, null);
    const output = applyEvolution(slots, evoInfernoMaelstrom, abilityDef)!;
    expect(output.evolved).toBe(true);
    expect(output.levelMax).toBe(6);
    // The cap is real: a level above it is clamped to 6 (R-10.8).
    output.applyLevel(7);
    expect(output.level).toBe(6);
  });

  it("R-5.17: evolution resets the output's cooldown to ready (the evolution reset point)", () => {
    const slots = createStartingLoadout(cinderBolt, null);
    // The output is created with a NON-zero cooldown, as an ingredient consumed
    // mid-cycle would be. Without the R-5.17 reset the cooldown would persist, so
    // this test fails if the reset is removed (a check that can fail).
    const output = applyEvolution(slots, evoInfernoMaelstrom, abilityDef, (d, slot, level) => {
      const instance = createAbilityInstance(d, slot, level);
      instance.startCooldown();
      return instance;
    })!;
    expect(output.cooldownRemainingTicks).toBe(0);
  });

  it("R-5.17: a level-up after evolution does NOT reset the cooldown (both directions)", () => {
    const slots = createStartingLoadout(cinderBolt, null);
    const output = applyEvolution(slots, evoInfernoMaelstrom, abilityDef)!;
    // Anchor the cooldown as a fire would, then level up.
    output.startCooldown();
    const anchored = output.cooldownRemainingTicks;
    expect(anchored).toBeGreaterThan(0);

    output.applyLevel(output.level + 1);

    // R-5.17: only run start and evolution reset; a level-up must not.
    expect(output.cooldownRemainingTicks).toBe(anchored);
  });
});
describe("R-10.12 evolution through applyUpgrade", () => {
  it("R-10.12: applying the carrier upgrade evolves the build and emits AbilityEvolved", () => {
    const events: GameEvent[] = [];
    const slots = createStartingLoadout(cinderBolt, null);
    (slots.active as (AbilityInstance | null)[])[1] = createAbilityInstance(cinderBolt, 1, 5);
    const state = createUpgradeApplicationState({
      slots,
      emit: (e) => events.push(e),
      abilityDef,
      evolutionDef: (id) => (id === evoInfernoMaelstrom.id ? evoInfernoMaelstrom : undefined),
    });

    applyUpgrade(state, evoInfernoMaelstromUpgrade, {
      upgradeDefId: evoInfernoMaelstromUpgrade.id,
      selectionId: 1,
    });

    const evolved = events.find(
      (e): e is GameEvent & { kind: "AbilityEvolved"; outputId: string } =>
        e.kind === "AbilityEvolved",
    );
    expect(evolved?.outputId).toBe(evoInfernoMaelstrom.recipe.outputAbilityDefId);
    expect(slots.active[1]?.defId).toBe(evoInfernoMaelstrom.recipe.outputAbilityDefId);
  });
});
