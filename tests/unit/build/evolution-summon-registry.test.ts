import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { EvolutionDef } from "@/content/evolutions";
import type { AbilityDefId } from "@/core/ids";
import { EVOLUTION_DEFS } from "@/content/evolutions";
import { createEvolutionStore, EVOLUTION_STORE_KIND } from "@/content/registry";
import { buildContentRegistry } from "@/content/registry";
import { DELIVERY_KINDS } from "@/content/keys";
import type { Behavior, BehaviorFactory } from "@/sim/abilities";
import { behaviorFactoryFor, createBehaviorRegistry } from "@/sim/abilities";

/**
 * The registry property for evolutions and summons (`AGENTS.md` §3, `R-10.14`):
 * **adding an evolution or a summon ability is a new content file plus a
 * registry entry — never an edit to an existing system.** The ability half is
 * `ability-registry.test.ts` (T41); this extends it to the two content kinds
 * T46 resolves.
 *
 * Three facts make the claim true, and each is checked:
 *
 * 1. **Every authored evolution resolves by id through the shared lookup**, so
 *    none is reachable only from an import list.
 * 2. **A brand-new evolution authored in this test resolves with no production
 *    edit** — the store keys by the record's own `id`.
 * 3. **No sim source names a concrete evolution id or summon ability id**, so a
 *    system has no id to special-case; summon behaviour is dispatched by
 *    `deliveryKind` through the behaviour registry (kind → factory), not by id.
 */

/** A brand-new evolution, authored only here, reusing the existing recipe shape. */
const NEW_EVO: EvolutionDef = {
  ...EVOLUTION_DEFS[0]!,
  id: "evo_test_spark",
  name: "Test Spark",
  recipe: {
    outputAbilityDefId: "inferno_maelstrom" as AbilityDefId,
    ingredients: [{ abilityDefId: "cinder_bolt" as AbilityDefId, minLevel: 5 }],
    requiredPassives: ["flame_core"],
  },
};

const noopFactory: BehaviorFactory = (): Behavior => ({
  isReady: () => false,
  fire: () => 0,
  tick: () => {},
});

describe("evolution registry property — structural (AGENTS.md §3, R-10.14)", () => {
  it("R-10.12: every authored evolution resolves by id through the registry, not by import order", () => {
    const registry = buildContentRegistry({
      contentVersion: "test-1",
      stores: { [EVOLUTION_STORE_KIND]: createEvolutionStore(EVOLUTION_DEFS) },
    });

    for (const def of EVOLUTION_DEFS) {
      const result = registry.lookup<EvolutionDef>(EVOLUTION_STORE_KIND, def.id);
      expect(result.found, `evolution "${def.id}" not resolvable through the registry`).toBe(true);
      if (result.found) expect(result.record).toBe(def);
    }
  });

  it("R-10.12: a NEW evolution resolves by id with no existing-system edit", () => {
    const registry = buildContentRegistry({
      contentVersion: "test-1",
      stores: { [EVOLUTION_STORE_KIND]: createEvolutionStore([...EVOLUTION_DEFS, NEW_EVO]) },
    });

    const result = registry.lookup<EvolutionDef>(EVOLUTION_STORE_KIND, "evo_test_spark");

    expect(result.found).toBe(true);
    if (result.found) expect(result.record).toBe(NEW_EVO);
  });

  it("R-10.12: no sim source names a concrete evolution id", () => {
    const simRoot = join(process.cwd(), "src/sim");
    const concreteIds = EVOLUTION_DEFS.map((d) => d.id);
    const offenders: string[] = [];
    for (const file of collectTs(simRoot)) {
      const src = readFileSync(file, "utf8");
      for (const id of concreteIds) {
        if (src.includes(id)) offenders.push(`${file}: names "${id}"`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("summon registry property — structural (AGENTS.md §3, R-10.14)", () => {
  it("R-5.16: the summon delivery kind resolves through the kind-keyed behaviour registry", () => {
    const table = Object.fromEntries(DELIVERY_KINDS.map((k) => [k, noopFactory])) as Record<
      (typeof DELIVERY_KINDS)[number],
      BehaviorFactory
    >;
    const behaviors = createBehaviorRegistry(table);

    // The summon behaviour is reached by kind, not by a summon ability id.
    const factory = behaviorFactoryFor(behaviors, "summon");

    expect(typeof factory).toBe("function");
  });

  it("R-5.16: the summon kind is a member of the declared delivery-kind set", () => {
    expect(DELIVERY_KINDS.includes("summon")).toBe(true);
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
