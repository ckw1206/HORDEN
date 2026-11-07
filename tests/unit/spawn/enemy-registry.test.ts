/**
 * `tests/unit/spawn/enemy-registry.test.ts` — the behaviour-module registry and
 * the archetype catalogue (`14` §2 kind 1; `06` §3.2, `R-11.3`, `R-18.16`).
 *
 * Every test names the `R-*` it asserts. The suite is deliberately
 * **bidirectional**: a one-directional test ("does an illegal key fail?") cannot
 * find a rule that **rejects legal input** (`AGENTS.md` §6's measured lesson), so
 * each property is asserted in both directions — registered ids must resolve, and
 * unregistered ids must fail by name.
 */

import { describe, expect, it } from "vitest";
import {
  BEHAVIOURS,
  IMPLEMENTED_BEHAVIOUR_IDS,
  behaviourFactoryFor,
  createBehaviourRegistry,
  validateBehaviourRefs,
} from "@/sim/ai/behaviours";
import { ENEMY_BEHAVIOUR_IDS, type EnemyBehaviourId } from "@/content/keys";
import { ENEMY_DEFS, enemyDefsById, type EnemyDef } from "@/content/enemies";

describe("behaviour registry (R-11.3, R-18.16)", () => {
  it("resolves every implemented behaviour id to a factory (R-11.3)", () => {
    // Direction 1: sanctioned input must pass. Every id the MVP implements
    // resolves, and the factory is callable.
    for (const id of IMPLEMENTED_BEHAVIOUR_IDS) {
      expect(BEHAVIOURS.has(id), `BEHAVIOURS should have "${id}"`).toBe(true);
      const factory = behaviourFactoryFor(BEHAVIOURS, id);
      expect(typeof factory).toBe("function");
    }
  });

  it("fails an unregistered behaviour id by name (R-18.16)", () => {
    // Direction 2: illegal input must fail. `pattern_scripted` is declared in the
    // key union but intentionally has no factory (R-11.3/R-11.19: mini-boss only,
    // no MVP encounter spawns one), so it must fail — by NAME.
    expect(ENEMY_BEHAVIOUR_IDS).toContain("pattern_scripted");
    expect(BEHAVIOURS.has("pattern_scripted")).toBe(false);
    expect(() => behaviourFactoryFor(BEHAVIOURS, "pattern_scripted")).toThrowError(
      /pattern_scripted/,
    );
  });

  it("does not register a module no MVP archetype consumes (AGENTS.md §5)", () => {
    // The ids 06 §3.2 sketches beyond the shipped set are not declared at all.
    // Declaring a module nobody consumes is placeholder scaffolding; this asserts
    // the vocabulary is R-11.3's four modules plus `flee_low_hp`, which the
    // event-tier `treasure_imp` (R-19.7) consumes.
    expect([...ENEMY_BEHAVIOUR_IDS].sort()).toEqual(
      ["flee_low_hp", "kite_ranged", "pattern_scripted", "pursue_melee", "rush_detonate"].sort(),
    );
    for (const absent of ["charge", "strafe", "summoner"]) {
      expect(BEHAVIOUR_IDS_INCLUDES(absent as EnemyBehaviourId)).toBe(false);
      expect(BEHAVIOURS.has(absent as EnemyBehaviourId)).toBe(false);
    }
  });

  it("rejects a registry entry keyed on a non-member id (R-11.3)", () => {
    // The registry may only key on the declared vocabulary. A dynamic entry list
    // carrying a foreign key is refused rather than silently registered.
    const bogus = createBehaviourRegistry as unknown as (
      entries: readonly (readonly [string, unknown])[],
    ) => unknown;
    expect(() => bogus([["not_a_behaviour", () => undefined]])).toThrowError(/not_a_behaviour/);
  });

  it("rejects a registered id whose factory is not a function (R-11.3)", () => {
    const withHole = createBehaviourRegistry as unknown as (
      entries: readonly (readonly [EnemyBehaviourId, unknown])[],
    ) => unknown;
    expect(() => withHole([["pursue_melee", undefined]])).toThrowError(/pursue_melee/);
  });

  it("reports a registry built from every implemented id as covering them (R-11.3)", () => {
    // The registered set and the implemented set agree — no drift between the
    // exported claim and the actual table.
    expect([...BEHAVIOURS.registeredIds()].sort()).toEqual([...IMPLEMENTED_BEHAVIOUR_IDS].sort());
  });
});

/** Local membership helper: `includes` on a `readonly EnemyBehaviourId[]`. */
function BEHAVIOUR_IDS_INCLUDES(id: EnemyBehaviourId): boolean {
  return ENEMY_BEHAVIOUR_IDS.includes(id);
}

describe("catalogue behaviour references (R-18.16)", () => {
  it("validates clean for the authored MVP catalogue (R-11.3)", () => {
    // Direction 1: every authored record's behaviour key resolves.
    expect(validateBehaviourRefs(ENEMY_DEFS)).toEqual([]);
  });

  it("fails a record naming pattern_scripted at load, by name (R-18.16)", () => {
    // Direction 2: a legal-shaped record naming the post-MVP module must be
    // rejected by content validation, and the issue must name the key.
    const source = ENEMY_DEFS[0];
    expect(source).toBeDefined();
    const broken: EnemyDef = {
      ...(source as EnemyDef),
      id: "test_miniboss" as EnemyDef["id"],
      behaviours: [{ key: "pattern_scripted", params: {} }],
    };

    const issues = validateBehaviourRefs([broken]);
    expect(issues).toHaveLength(1);
    const issue = issues[0];
    expect(issue?.enemyDefId).toBe("test_miniboss");
    expect(issue?.ruleId).toBe("R-18.16");
    expect(issue?.message).toContain("pattern_scripted");
  });

  it("reports every broken record, not just the first (AGENTS.md §4)", () => {
    const a: EnemyDef = {
      ...(ENEMY_DEFS[0] as EnemyDef),
      id: "broken_a" as EnemyDef["id"],
      behaviours: [{ key: "pattern_scripted", params: {} }],
    };
    const b: EnemyDef = {
      ...(ENEMY_DEFS[1] as EnemyDef),
      id: "broken_b" as EnemyDef["id"],
      behaviours: [{ key: "pattern_scripted", params: {} }],
    };
    const issues = validateBehaviourRefs([a, b]);
    expect(issues).toHaveLength(2);
    expect(issues.map((i) => i.enemyDefId)).toEqual(["broken_a", "broken_b"]);
  });
});

describe("the enemy catalogue (R-11.1, 06 §2.3)", () => {
  it("holds exactly the five MVP basic archetypes (R-11.1) plus the R-19.7 event record", () => {
    expect(ENEMY_DEFS).toHaveLength(6);
    expect(
      ENEMY_DEFS.filter((d) => d.spawn.directorEligible)
        .map((d) => d.id)
        .sort(),
    ).toEqual(
      ["basic_crawler", "explosive_bloom", "fast_skitter", "ranged_spitter", "tank_bulwark"].sort(),
    );
  });

  it("gives every record the displayName 06 §2.3 names", () => {
    const byId = enemyDefsById();
    expect(byId.get("basic_crawler")?.displayName).toBe("Gloomimp");
    expect(byId.get("fast_skitter")?.displayName).toBe("Flitfiend");
    expect(byId.get("tank_bulwark")?.displayName).toBe("Obsidian Brute");
    expect(byId.get("ranged_spitter")?.displayName).toBe("Bogcaster");
    expect(byId.get("explosive_bloom")?.displayName).toBe("Blastling");
  });

  it("keys the catalogue by id, independent of array order (AGENTS.md §4)", () => {
    const byId = enemyDefsById();
    expect(byId.size).toBe(ENEMY_DEFS.length);
    for (const def of ENEMY_DEFS) {
      expect(byId.get(def.id)).toBe(def);
    }
  });

  it("carries the explosive-only flags on the explosive archetype alone (R-3.10, R-11.10)", () => {
    for (const def of ENEMY_DEFS) {
      const isExplosive = def.tier === "explosive";
      expect(def.flags.contactDamage).toBe(isExplosive);
      expect(def.flags.selfDetonates).toBe(isExplosive);
    }
  });

  it("stagger-resists only where R-11.11 says (poise >= 1 for the tank) (R-11.11)", () => {
    const byId = enemyDefsById();
    expect(byId.get("tank_bulwark")?.stats.poise).toBeGreaterThanOrEqual(1);
    for (const id of ["basic_crawler", "fast_skitter", "ranged_spitter", "explosive_bloom"]) {
      expect(byId.get(id)?.stats.poise).toBe(0);
    }
  });
});
