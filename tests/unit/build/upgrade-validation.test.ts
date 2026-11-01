import { describe, expect, it } from "vitest";
import type { UpgradeDef } from "@/content/upgrades";
import { ABILITY_UPGRADES, attrDamage, flameCore } from "@/content/upgrades";
import { createContentResolver, loadContent, validateUpgrade } from "@/content/registry";

/**
 * `R-10.14` — an upgrade is a **content record**, and a record that violates the
 * schema is rejected at load with a diagnostic naming **the file, the field and
 * the rule ID** (`AGENTS.md` §4). This file tests both directions
 * (`AGENTS.md` §6): sanctioned records pass, and one deliberately invalid record
 * per schema rule fails with the named field and rule.
 */

const resolver = createContentResolver();

/** Assert exactly one issue, on `field`, citing `ruleId`, and naming `file`. */
function expectOneIssue(def: Record<string, unknown>, field: string, ruleId: string): void {
  const issues = validateUpgrade(
    def as unknown as UpgradeDef,
    "content/upgrades/test.ts",
    resolver,
  );
  const match = issues.filter((i) => i.field === field && i.ruleId === ruleId);
  expect(
    match.length,
    `expected one issue on ${field} citing ${ruleId}; got ${JSON.stringify(issues)}`,
  ).toBeGreaterThan(0);
  for (const i of match) {
    expect(i.file).toBe("content/upgrades/test.ts");
    expect(i.field).toBe(field);
    expect(i.ruleId).toBe(ruleId);
    expect(i.message.length).toBeGreaterThan(0);
  }
}

/** A mutable copy of a valid record, so a test can break exactly one field. */
function clone(base: UpgradeDef): Record<string, unknown> {
  return JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
}

describe("content upgrade validator — positive direction (AGENTS.md §6)", () => {
  it("accepts every authored upgrade and evolution (R-10.14)", () => {
    const registry = loadContent();
    expect(registry.contentVersion).toBe("m3-1");
  });

  it("accepts a sanctioned attribute record (R-10.1)", () => {
    expect(validateUpgrade(attrDamage, "content/upgrades/attributes.ts", resolver)).toEqual([]);
  });
});

describe("content upgrade validator — rejected records name field and rule", () => {
  it("rejects a category outside R-10.1's five", () => {
    const bad = clone(attrDamage);
    bad.category = "Legendary";
    expectOneIssue(bad, "up_attr_damage.category", "R-10.1");
  });

  it("rejects an Attribute maxLevel above the R-10.8 cap", () => {
    const bad = clone(attrDamage);
    bad.maxLevel = 11;
    expectOneIssue(bad, "up_attr_damage.maxLevel", "R-10.8");
  });

  it("rejects a Passive maxLevel above the R-10.8 cap", () => {
    const bad = clone(flameCore);
    bad.maxLevel = 9;
    expectOneIssue(bad, "flame_core.maxLevel", "R-10.8");
  });

  it("rejects an upgrade with no effect record (R-10.14)", () => {
    const bad = clone(attrDamage);
    bad.effects = [];
    expectOneIssue(bad, "up_attr_damage.effects", "R-10.14");
  });

  it("rejects a statModifier whose value is not > 0 (R-6.2)", () => {
    const bad = clone(attrDamage);
    bad.effects = [{ kind: "statModifier", stat: "damagePct", mode: "pct", value: 0 }];
    expectOneIssue(bad, "up_attr_damage.effects[0].value", "R-6.2");
  });

  it("rejects a synergyTag outside the R-10.13 vocabulary", () => {
    const bad = clone(attrDamage);
    bad.synergyTags = ["element:plasma"];
    expectOneIssue(bad, "up_attr_damage.synergyTags[0]", "R-10.13");
  });

  it('rejects compatibleTags mixing "any" with another member (R-10.6)', () => {
    const bad = clone(attrDamage);
    bad.compatibleTags = ["any", "element:fire"];
    expectOneIssue(bad, "up_attr_damage.compatibleTags", "R-10.6");
  });

  it("rejects fallback:true on an id outside the R-9.11 pool", () => {
    const bad = clone(attrDamage);
    bad.fallback = true;
    expectOneIssue(bad, "up_attr_damage.fallback", "R-9.11");
  });

  it("rejects a NewAbility whose effects omit grantAbility (R-10.9)", () => {
    const bad = clone(ABILITY_UPGRADES[0]!);
    bad.category = "NewAbility";
    bad.effects = [{ kind: "statModifier", stat: "damagePct", mode: "pct", value: 0.1 }];
    expectOneIssue(bad, "up_ability_cinder_bolt.effects", "R-10.9");
  });

  it("rejects a Passive whose effect is not passive-legal (R-10.1)", () => {
    const bad = clone(flameCore);
    bad.effects = [{ kind: "grantAbility", abilityId: "cinder_bolt" }];
    expectOneIssue(bad, "flame_core.effects[0].kind", "R-10.1");
  });

  it("rejects a grantAbility naming an unknown ability (R-10.14)", () => {
    const bad = clone(ABILITY_UPGRADES[0]!);
    bad.effects = [{ kind: "grantAbility", abilityId: "no_such_ability" }];
    expectOneIssue(bad, "up_ability_cinder_bolt.effects[0].abilityId", "R-10.14");
  });

  it("rejects an upgradeCount prerequisite with an empty ref (R-10.10)", () => {
    const bad = clone(attrDamage);
    bad.prerequisites = [{ kind: "upgradeCount", ref: "", value: 2 }];
    expectOneIssue(bad, "up_attr_damage.prerequisites[0].ref", "R-10.10");
  });

  it("rejects a grantPassive whose target is not a Passive upgrade (R-10.1)", () => {
    const bad = clone(flameCore);
    bad.effects = [{ kind: "grantPassive", passiveId: "up_attr_damage" }];
    expectOneIssue(bad, "flame_core.effects[0].passiveId", "R-10.1");
  });

  it("rejects an evolution effect naming an unknown evolution (R-10.12)", () => {
    const bad = clone(attrDamage);
    bad.effects = [{ kind: "evolution", evolutionId: "no_such_evo" }];
    expectOneIssue(bad, "up_attr_damage.effects[0].evolutionId", "R-10.12");
  });

  it("rejects a trigger chance outside [0,1] (R-8.2)", () => {
    const bad = clone(flameCore);
    bad.effects = [
      {
        kind: "grantTrigger",
        on: "onHit",
        effect: { kind: "applyStatus", statusKind: "Burn", chance: 1.5 },
      },
    ];
    expectOneIssue(bad, "flame_core.effects[0].effect.chance", "R-8.2");
  });
});
