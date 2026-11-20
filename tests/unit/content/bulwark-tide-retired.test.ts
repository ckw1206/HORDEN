/**
 * D-556: `bulwark_tide` is retired. No record, registry entry, class pool, creature, evolution or
 * upgrade names it, and the content that remains still validates (R-21.1, R-20.1).
 */
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS, abilityDefsById, abilityRowOf } from "@/content/abilities";
import { CLASS_DEFS } from "@/content/classes";
import { CHARACTER_DEFS } from "@/content/creatures";
import { EVOLUTION_DEFS } from "@/content/evolutions";
import { UPGRADE_DEFS } from "@/content/upgrades";
import { validateClasses } from "@/content/classes/validate";
import {
  createContentResolver,
  validateCreature,
  validateCreatureCatalog,
} from "@/content/registry";

describe("R-21.1: bulwark_tide is retired (D-556)", () => {
  it("is in no ability catalogue, registry lookup, class pool, creature, evolution or upgrade", () => {
    expect(ABILITY_DEFS.map((d) => d.id)).not.toContain("bulwark_tide");
    expect(abilityDefsById(ABILITY_DEFS).has("bulwark_tide")).toBe(false);
    expect(abilityRowOf("bulwark_tide")).toBe(-1);
    for (const [name, defs] of [
      ["abilities", ABILITY_DEFS],
      ["classes", CLASS_DEFS],
      ["creatures", CHARACTER_DEFS],
      ["evolutions", EVOLUTION_DEFS],
      ["upgrades", UPGRADE_DEFS],
    ] as const) {
      expect(JSON.stringify(defs), name).not.toContain("bulwark_tide");
    }
  });

  it("leaves the remaining content valid", () => {
    expect(validateClasses(CLASS_DEFS, abilityDefsById(ABILITY_DEFS))).toEqual([]);
    const resolver = createContentResolver();
    for (const def of CHARACTER_DEFS) {
      expect(validateCreature(def, `content/creatures/${def.id}.ts`, resolver), def.id).toEqual([]);
    }
    const report = validateCreatureCatalog(
      CHARACTER_DEFS.map((def) => ({ file: `content/creatures/${def.id}.ts`, def })),
      resolver,
    );
    expect(report.issues).toEqual([]);
  });
});
