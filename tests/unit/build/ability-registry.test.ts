import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { AbilityDef } from "@/content/abilities";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import { createAbilityStore } from "@/content/registry";
import { buildContentRegistry } from "@/content/registry";
import { DELIVERY_KINDS } from "@/content/keys";
import type { Behavior, BehaviorFactory } from "@/sim/abilities";
import { behaviorFactoryFor, createBehaviorRegistry } from "@/sim/abilities";

/**
 * The task's **registry property**: adding an ability is a new content record,
 * never an edit to an existing system (`04` §1, `R-10.14`). Three halves are
 * tested here, because a claim that "the registry makes it data-only" is worth
 * nothing without each:
 *
 * 1. **A brand-new ability resolves through the shared lookup with no system
 *    edit.** The def below is authored *in this test*, reusing an existing
 *    `deliveryKind`; it is reachable by id through the content registry and its
 *    behaviour through the behaviour registry without any production file
 *    knowing the new id.
 * 2. **The behaviour registry is total over the declared kinds.** A missing
 *    factory is a compile error *and* a named runtime error.
 * 3. **No `switch`/`if` on `deliveryKind` exists outside the registry**, read
 *    from source, so the dispatch stays in one file by construction.
 */

/** A brand-new ability, authored only here, reusing the existing `projectile` kind. */
const NEW_ABILITY: AbilityDef = {
  id: "test_spark_volley" as AbilityDef["id"],
  name: "Spark Volley",
  description: "A test-only ability that must need no system edit.",
  iconId: "ico_test_spark_volley",
  element: "Fire",
  category: "projectile",
  synergyTags: [],
  rarity: "Common",
  trigger: "interval",
  attackIntervalS: 1.0,
  castTimeS: 0,
  charges: 1,
  targetStrategy: "nearest",
  targetFilter: "enemy",
  range: 10,
  requireLineOfSight: false,
  aimInherit: false,
  shape: "point",
  radiusM: 0,
  angleDeg: 45,
  areaDurationS: 0,
  areaTickIntervalS: 0.5,
  deliveryKind: "projectile",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 12,
  lifetimeS: 3.0,
  baseDamage: 5,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1],
  statusApplications: [],
  multiHitTicks: 1,
  multiHitIntervalS: 0,
  piercing: 0,
  projectileCount: 1,
  spreadJitterDeg: 2,
  bounceCount: 0,
  knockback: 0,
  stunChance: 0,
  chainCount: 0,
  chainRangeM: 0,
  summon: null,
  levelDescriptions: [],
  upgradeTrack: [],
  levelMax: 5,
  evolutionIngredientOf: [],
  isUltimate: false,
};

/** A test-only factory: the kind's implementation would come from a behaviour file (04 §4.5). */
const noopFactory: BehaviorFactory = (): Behavior => ({
  isReady: () => false,
  fire: () => 0,
  tick: () => {},
});

/** Remove `/* … *\/` and `// …` comments so only executable text is scanned. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

describe("sim/abilities behaviour registry — the registry property (R-10.14)", () => {
  it("resolves a NEW ability through the content registry with no existing-system edit (R-10.14)", () => {
    // The only production calls are the generic store and registry; the new def
    // is data. Nothing in `sim/systems/**` or any existing ability names it.
    const registry = buildContentRegistry({
      contentVersion: "test-1",
      stores: { ability: createAbilityStore([...ABILITY_DEFS, NEW_ABILITY]) },
    });

    const result = registry.lookup<AbilityDef>("ability", "test_spark_volley");

    expect(result.found).toBe(true);
    if (result.found) {
      expect(result.record).toBe(NEW_ABILITY);
    }
  });

  it("resolves the NEW ability's behaviour through the kind-keyed registry (R-10.14)", () => {
    const table = Object.fromEntries(DELIVERY_KINDS.map((k) => [k, noopFactory])) as Record<
      (typeof DELIVERY_KINDS)[number],
      BehaviorFactory
    >;
    const behaviors = createBehaviorRegistry(table);

    const factory = behaviorFactoryFor(behaviors, NEW_ABILITY.deliveryKind);

    expect(typeof factory).toBe("function");
  });

  it("keys the store by record id, independent of catalogue order (R-10.14)", () => {
    const forward = abilityDefsById([...ABILITY_DEFS, NEW_ABILITY]);
    const reversed = abilityDefsById([...ABILITY_DEFS, NEW_ABILITY].reverse());

    expect(forward.get("test_spark_volley")).toBe(NEW_ABILITY);
    expect(reversed.get("test_spark_volley")).toBe(NEW_ABILITY);
  });

  it("is total over DELIVERY_KINDS — a missing factory throws a named error (R-18.16)", () => {
    const table = Object.fromEntries(DELIVERY_KINDS.map((k) => [k, noopFactory])) as Record<
      (typeof DELIVERY_KINDS)[number],
      BehaviorFactory
    >;
    // Delete one entry to simulate a partial table a cast could hide from the type.
    const partial = { ...table } as Record<string, BehaviorFactory | undefined>;
    delete partial["chain"];

    expect(() => createBehaviorRegistry(partial as never)).toThrow(
      /no factory registered for deliveryKind "chain"/,
    );
  });
});

/**
 * The no-switch guard, read from source: grep the sim tree for a `switch`/`if`
 * chain on a content-kind field. `04` §4.4: no module outside the behaviour
 * registry may branch on `deliveryKind`, `category`, or any other content-kind
 * string.
 */
describe("sim/abilities behaviour registry — no switch outside the registry (R-10.14)", () => {
  it("no sim file branches on a content-kind field outside behaviors/registry.ts", () => {
    const simRoot = join(process.cwd(), "src/sim");
    const kindField = String.raw`(?:\.|def\.|ability\.|instance\.)?(?:deliveryKind|category|trigger)`;
    const switchOnKind = new RegExp(String.raw`switch\s*\([^)]*${kindField}`);
    const ifOnKind = new RegExp(String.raw`${kindField}\s*===\s*"`);
    const offenders: string[] = [];
    for (const file of collectTs(simRoot)) {
      if (file.endsWith("behaviors/registry.ts")) continue;
      const src = readFileSync(file, "utf8");
      if (switchOnKind.test(src) || ifOnKind.test(src)) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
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

/**
 * The registry property, demonstrated structurally (`AGENTS.md` §3): adding an
 * ability is a new file plus a registry entry, never an edit to an existing
 * system. Two facts together are what make that true, and each is checked here:
 *
 * - **Every content record resolves through the registry** — no ability id is
 *   reachable only from an import list.
 * - **No sim file names a concrete ability id** — a system cannot special-case
 *   an ability, because it has no id to compare against.
 */
describe("sim/abilities registry property — structural (AGENTS.md §3, R-10.14)", () => {
  it("every content record resolves by id through the registry, not by import order (R-10.14)", () => {
    const registry = buildContentRegistry({
      contentVersion: "test-1",
      stores: { ability: createAbilityStore(ABILITY_DEFS) },
    });

    for (const def of ABILITY_DEFS) {
      const result = registry.lookup<AbilityDef>("ability", def.id);
      expect(result.found, `ability "${def.id}" not resolvable through the registry`).toBe(true);
      if (result.found) expect(result.record).toBe(def);
    }
  });

  it("no sim or registry source names a concrete ability id (R-10.14)", () => {
    const roots = [join(process.cwd(), "src/sim"), join(process.cwd(), "src/content/registry")];
    const concreteIds = ABILITY_DEFS.map((d) => d.id as string);
    const offenders: string[] = [];
    for (const root of roots) {
      for (const file of collectTs(root)) {
        const code = stripComments(readFileSync(file, "utf8"));
        for (const id of concreteIds) {
          // A concrete id is only a branch on content when it appears as a string
          // literal; prose in comments and substrings of identifiers do not count.
          if (new RegExp(`["'\`]${id}["'\`]`).test(code)) {
            offenders.push(`${file}: names "${id}"`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
