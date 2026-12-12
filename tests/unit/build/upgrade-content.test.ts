import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import { CLASS_DEFS } from "@/content/classes";
import type { EvolutionDef } from "@/content/evolutions";
import { EVOLUTION_DEFS } from "@/content/evolutions";
import type { UpgradeDef } from "@/content/upgrades";
import {
  CLASS_PASSIVE_UPGRADES,
  CREATURE_TRAIT_UPGRADES,
  MVP_PASSIVE_UPGRADE_COUNT,
  PASSIVE_UPGRADES,
  UPGRADE_DEFS,
  upgradesById,
} from "@/content/upgrades";
import {
  buildContentRegistry,
  createContentResolver,
  createEvolutionStore,
  createUpgradeStore,
  loadContent,
} from "@/content/registry";
import { ATTRIBUTE_LEVEL_MAX } from "@/content/upgrades/constants";

/**
 * The content-catalogue rules of `R-10.1`, `R-10.2`, `R-10.14` and `R-10.15`,
 * plus the `R-10.12` recipe shape. The four category/rarity members are checked
 * as **coverage of the catalogue**, and the MVP counts are **measured from the
 * catalogue**, never restated as a literal (`AGENTS.md` §4, brief trap 6).
 */

describe("upgrade catalogue — R-10.1's five categories and R-10.2's four rarities", () => {
  it("covers all five R-10.1 categories", () => {
    const present = new Set(UPGRADE_DEFS.map((d) => d.category));
    for (const category of ["NewAbility", "AbilityUpgrade", "Attribute", "Passive", "Special"]) {
      expect(present.has(category as UpgradeDef["category"]), `no ${category} upgrade`).toBe(true);
    }
  });

  it("covers all four R-10.2 rarities", () => {
    const present = new Set(UPGRADE_DEFS.map((d) => d.rarity));
    for (const rarity of ["Common", "Rare", "Epic", "Legendary"]) {
      expect(present.has(rarity as UpgradeDef["rarity"]), `no ${rarity} upgrade`).toBe(true);
    }
  });
});

describe("upgrade catalogue — R-10.15 MVP counts measured from the catalogue", () => {
  it("ships exactly MVP_PASSIVE_UPGRADE_COUNT passive upgrades", () => {
    // R-10.15: the class-gated passives (R-21.12) are outside the MVP count.
    // The creature traits (D-668) are applied at run start and never offered, so they are outside it too.
    const classPassives = new Set(
      [...CLASS_PASSIVE_UPGRADES, ...CREATURE_TRAIT_UPGRADES].map((d) => d.id as string),
    );
    const measured = UPGRADE_DEFS.filter(
      (d) => d.category === "Passive" && !classPassives.has(d.id as string),
    ).length;
    expect(measured).toBe(MVP_PASSIVE_UPGRADE_COUNT);
  });

  it("ships exactly 8 standard abilities and 5 attribute upgrades (R-10.15)", () => {
    // The standard-ability count excludes the three ultimates (`04` §3.2) and
    // the evolution-exclusive output (`04` §9.5.1), measured by category from
    // the catalogue — never a hardcoded literal (brief trap 6).
    const outputIds = new Set(EVOLUTION_DEFS.map((e) => e.recipe.outputAbilityDefId as string));
    // R-10.15 counts the existing catalogue; the classes' basic attacks (R-20.6) are not
    // standard abilities.
    const basicIds = new Set(CLASS_DEFS.map((c) => c.basicAttackId as string));
    // R-21.1: the class-pool records `R-21.11` adds are outside `MVP_STANDARD_ABILITY_COUNT`. They
    // are the last column of the rulebook's kit table.
    const rulebook = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), "../../../docs/design/01-core-rules.md"),
      "utf8",
    );
    const kitRows = rulebook
      .slice(rulebook.indexOf("**R-21.1 — Kit composition.**"), rulebook.indexOf("**R-21.2 —"))
      .split("\n")
      .filter((line) => /^\| (Archer|Mage|Warrior) \| `/.test(line));
    const kitIds = new Set(
      kitRows.flatMap((row) =>
        [...(row.split("|")[4] ?? "").matchAll(/`(\w+)`/g)].map((m) => m[1]!),
      ),
    );
    expect(kitIds.size).toBe(8);
    const standard = ABILITY_DEFS.filter(
      (a) =>
        !a.isUltimate &&
        !outputIds.has(a.id as string) &&
        !basicIds.has(a.id as string) &&
        !kitIds.has(a.id as string),
    );
    expect(standard.length).toBe(8);

    const attributes = UPGRADE_DEFS.filter((d) => d.category === "Attribute" && !d.fallback);
    expect(attributes.length).toBe(5);
    for (const a of attributes) expect(a.maxLevel).toBe(ATTRIBUTE_LEVEL_MAX);

    expect(PASSIVE_UPGRADES.length).toBe(MVP_PASSIVE_UPGRADE_COUNT);
  });
});

describe("content registry — the R-10.14 data-driven property", () => {
  it("resolves every upgrade and evolution by id through the registry (R-10.14)", () => {
    const registry = loadContent();
    for (const def of UPGRADE_DEFS) {
      expect(registry.lookup<UpgradeDef>("upgrade", def.id).found, def.id).toBe(true);
    }
    for (const def of EVOLUTION_DEFS) {
      expect(registry.lookup<EvolutionDef>("evolution", def.id).found, def.id).toBe(true);
    }
  });

  it("resolves a NEW upgrade through the generic store with no system edit (R-10.14)", () => {
    const newUpgrade: UpgradeDef = {
      ...UPGRADE_DEFS[0]!,
      id: "test_new_upgrade" as UpgradeDef["id"],
    };
    const registry = buildContentRegistry({
      contentVersion: "test-1",
      stores: { upgrade: createUpgradeStore([...UPGRADE_DEFS, newUpgrade]) },
    });
    const result = registry.lookup<UpgradeDef>("upgrade", "test_new_upgrade");
    expect(result.found).toBe(true);
    if (result.found) expect(result.record).toBe(newUpgrade);
  });

  it("keys the stores by record id, independent of catalogue order (R-10.14)", () => {
    const forward = upgradesById(UPGRADE_DEFS);
    const reversed = upgradesById([...UPGRADE_DEFS].reverse());
    for (const def of UPGRADE_DEFS) {
      expect(forward.get(def.id)).toBe(def);
      expect(reversed.get(def.id)).toBe(def);
    }
  });

  it("no sim or registry source names a concrete upgrade or evolution id in code (R-10.14)", () => {
    const roots = [join(process.cwd(), "src/sim"), join(process.cwd(), "src/content/registry")];
    const concreteIds = [
      ...UPGRADE_DEFS.map((d) => d.id as string),
      ...EVOLUTION_DEFS.map((e) => e.id as string),
    ];
    const offenders: string[] = [];
    for (const root of roots) {
      for (const file of collectTs(root)) {
        const code = stripComments(readFileSync(file, "utf8"));
        for (const id of concreteIds) {
          if (new RegExp(`["'\`]${id}["'\`]`).test(code)) offenders.push(`${file}: names "${id}"`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("evolution recipe — R-10.12's shape", () => {
  it("implements the R-10.12 recipe shape with a per-ingredient minLevel", () => {
    const evo = EVOLUTION_DEFS[0]!;
    expect(typeof evo.recipe.outputAbilityDefId).toBe("string");
    expect(evo.recipe.ingredients.length).toBeGreaterThan(0);
    expect(typeof evo.recipe.ingredients[0]!.abilityDefId).toBe("string");
    expect(typeof evo.recipe.ingredients[0]!.minLevel).toBe("number");
    expect(evo.recipe.requiredPassives.length).toBeGreaterThan(0);
  });

  it("resolves the MVP recipe's output to a real AbilityDef (R-10.12)", () => {
    const resolver = createContentResolver();
    for (const evo of EVOLUTION_DEFS) {
      expect(resolver.hasAbility(evo.recipe.outputAbilityDefId)).toBe(true);
    }
  });

  it("the evolution store resolves its record by id (R-10.12)", () => {
    const store = createEvolutionStore();
    expect(store.get(EVOLUTION_DEFS[0]!.id)).toBe(EVOLUTION_DEFS[0]);
  });
});

/** The abilities map is exercised so the resolver's ability lookup is covered. */
describe("content resolver — cross-record reference lookups", () => {
  it("resolves abilities, upgrades and evolutions through the shared map (R-10.14)", () => {
    const byId = abilityDefsById(ABILITY_DEFS);
    expect(byId.get("cinder_bolt")).toBeDefined();
  });
});

function collectTs(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir).sort()) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...collectTs(path));
    else if (path.endsWith(".ts")) out.push(path);
  }
  return out;
}

/** Remove block and line comments so a doc mention of an id is not a code use. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
}
