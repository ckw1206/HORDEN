import { describe, expect, it } from "vitest";
import type { EvolutionDef } from "@/content/evolutions";
import { evoInfernoMaelstrom } from "@/content/evolutions";
import { createContentResolver, loadContent, validateEvolution } from "@/content/registry";

/**
 * `R-10.12` — the evolution recipe is data validated at load. This file tests
 * both directions (`AGENTS.md` §6): the sanctioned MVP recipe passes, and one
 * deliberately invalid record per recipe rule fails with the named field and
 * rule ID.
 */

const resolver = createContentResolver();

function expectOneIssue(def: Record<string, unknown>, field: string, ruleId: string): void {
  const issues = validateEvolution(
    def as unknown as EvolutionDef,
    "content/evolutions/test.ts",
    resolver,
  );
  const match = issues.filter((i) => i.field === field && i.ruleId === ruleId);
  expect(
    match.length,
    `expected an issue on ${field} citing ${ruleId}; got ${JSON.stringify(issues)}`,
  ).toBeGreaterThan(0);
  for (const i of match) {
    expect(i.file).toBe("content/evolutions/test.ts");
    expect(i.field).toBe(field);
    expect(i.ruleId).toBe(ruleId);
  }
}

function clone(base: EvolutionDef): Record<string, unknown> {
  return JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
}

/** A loose object view, so a test mutates one field without a cast at each site. */
function rec(value: unknown): Record<string, unknown> {
  return value as Record<string, unknown>;
}

/** A loose array view for the same reason. */
function list(value: unknown): unknown[] {
  return value as unknown[];
}

describe("content evolution validator — positive direction (AGENTS.md §6)", () => {
  it("accepts the sanctioned MVP recipe and loads the catalogue (R-10.12)", () => {
    expect(validateEvolution(evoInfernoMaelstrom, "content/evolutions/test.ts", resolver)).toEqual(
      [],
    );
    expect(loadContent().contentVersion).toBe("m3-1");
  });
});

describe("content evolution validator — rejected recipes name field and rule", () => {
  it("rejects an empty ingredient list (R-10.12)", () => {
    const bad = clone(evoInfernoMaelstrom);
    rec(bad.recipe).ingredients = [];
    expectOneIssue(bad, "evo_inferno_maelstrom.recipe.ingredients", "R-10.12");
  });

  it("rejects an empty requiredPassives list (R-10.12)", () => {
    const bad = clone(evoInfernoMaelstrom);
    rec(bad.recipe).requiredPassives = [];
    expectOneIssue(bad, "evo_inferno_maelstrom.recipe.requiredPassives", "R-10.12");
  });

  it("rejects a minLevel above ABILITY_LEVEL_MAX (R-10.12)", () => {
    const bad = clone(evoInfernoMaelstrom);
    rec(list(rec(bad.recipe).ingredients)[0]).minLevel = 6;
    expectOneIssue(bad, "evo_inferno_maelstrom.recipe.ingredients[0].minLevel", "R-10.12");
  });

  it("rejects an ingredient ability that could never reach the required level (R-10.12)", () => {
    // A local resolver whose "weak_bolt" caps at level 3, so it can never arm a
    // minLevel-5 recipe. The control variable (levelMax) is what varies.
    const bad = clone(evoInfernoMaelstrom);
    rec(list(rec(bad.recipe).ingredients)[0]).abilityDefId = "weak_bolt";
    const weakResolver = {
      ...resolver,
      hasAbility: (id: string) => resolver.hasAbility(id) || id === "weak_bolt",
      ability: (id: string) =>
        id === "weak_bolt"
          ? ({ levelMax: 3 } as ReturnType<typeof resolver.ability>)
          : resolver.ability(id),
    };
    const issues = validateEvolution(
      bad as unknown as EvolutionDef,
      "content/evolutions/test.ts",
      weakResolver,
    );
    const match = issues.filter(
      (i) =>
        i.field === "evo_inferno_maelstrom.recipe.ingredients[0].abilityDefId" &&
        i.ruleId === "R-10.12",
    );
    expect(match.length, JSON.stringify(issues)).toBeGreaterThan(0);
  });

  it("rejects an ingredient naming an unknown ability (R-10.12)", () => {
    const bad = clone(evoInfernoMaelstrom);
    rec(list(rec(bad.recipe).ingredients)[0]).abilityDefId = "ghost_bolt";
    expectOneIssue(bad, "evo_inferno_maelstrom.recipe.ingredients[0].abilityDefId", "R-10.12");
  });

  it("rejects an output that is also its own ingredient (R-10.12)", () => {
    const bad = clone(evoInfernoMaelstrom);
    rec(bad.recipe).outputAbilityDefId = "cinder_bolt";
    expectOneIssue(bad, "evo_inferno_maelstrom.recipe.outputAbilityDefId", "R-10.12");
  });

  it("rejects an output naming no ability (R-10.12)", () => {
    const bad = clone(evoInfernoMaelstrom);
    rec(bad.recipe).outputAbilityDefId = "no_such_output";
    expectOneIssue(bad, "evo_inferno_maelstrom.recipe.outputAbilityDefId", "R-10.12");
  });

  it("rejects a required passive that is not a Passive upgrade (R-10.12)", () => {
    const bad = clone(evoInfernoMaelstrom);
    rec(bad.recipe).requiredPassives = ["up_attr_damage"];
    expectOneIssue(bad, "evo_inferno_maelstrom.recipe.requiredPassives[0]", "R-10.12");
  });

  it("rejects empty overrides (R-10.12)", () => {
    const bad = clone(evoInfernoMaelstrom);
    bad.overrides = {};
    expectOneIssue(bad, "evo_inferno_maelstrom.overrides", "R-10.12");
  });

  it("rejects a magnitude-only evolution that changes no dimension (R-10.12)", () => {
    const bad = clone(evoInfernoMaelstrom);
    bad.overrides = { baseDamage: 99 };
    bad.changedDimensions = [];
    expectOneIssue(bad, "evo_inferno_maelstrom.overrides", "R-10.12");
    expectOneIssue(bad, "evo_inferno_maelstrom.changedDimensions", "R-10.12");
  });

  it("rejects changedDimensions naming no dimension (R-10.12)", () => {
    const bad = clone(evoInfernoMaelstrom);
    bad.changedDimensions = [];
    expectOneIssue(bad, "evo_inferno_maelstrom.changedDimensions", "R-10.12");
  });

  it("rejects an overrides that renames the wire id (R-10.12)", () => {
    const bad = clone(evoInfernoMaelstrom);
    bad.overrides = { deliveryKind: "aura", id: "renamed" };
    expectOneIssue(bad, "evo_inferno_maelstrom.overrides.id", "R-10.12");
  });

  it("rejects an outputStartLevel below 1 (R-10.12)", () => {
    const bad = clone(evoInfernoMaelstrom);
    bad.outputStartLevel = 0;
    expectOneIssue(bad, "evo_inferno_maelstrom.outputStartLevel", "R-10.12");
  });

  it("rejects a carrier upgrade that is not a Special upgrade (R-10.12)", () => {
    const bad = clone(evoInfernoMaelstrom);
    bad.ingredientUpgradeIds = ["up_attr_damage"];
    expectOneIssue(bad, "evo_inferno_maelstrom.ingredientUpgradeIds[0]", "R-10.12");
  });
});
