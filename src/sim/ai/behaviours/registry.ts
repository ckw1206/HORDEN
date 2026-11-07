/**
 * `sim/ai/behaviours/registry` — the enemy behaviour dispatch table
 * (`06` §3.2, `R-11.3`, `R-18.16`, L2).
 *
 * This is **the single place a behaviour `kind` is named**. Every other module
 * resolves an archetype's behaviour through {@link behaviourFactoryFor} and never
 * compares the key itself, so adding a **behaviour** is a new factory module plus
 * one registration line (`06` §3.5), and adding an **archetype** that reuses an
 * existing behaviour is a content-only change — no existing system file is edited
 * (`AGENTS.md` §3, `10` §7.2).
 *
 * **Registration is total over what is implemented, and deliberately partial over
 * what is declared.** `R-11.3` names four MVP modules; the three with a live M4
 * consumer — `pursue_melee`, `kite_ranged`, `rush_detonate` — are registered here.
 * `pattern_scripted` is **declared in the key union but has no factory**: `R-11.3`
 * and `R-11.19` scope it to mini-bosses, and no MVP encounter spawns one. A record
 * that names it therefore fails {@link validateBehaviourRefs} **by name** at load
 * (`R-18.16`), which is the required failure — not a runtime branch and not a
 * silent no-op (`AGENTS.md` §5: no fake functionality).
 *
 * That partiality is why the registry is a `ReadonlyMap` and **not** a
 * `Record<EnemyBehaviourId, BehaviourFactory>`: a `Record` would make totality a
 * compile-time obligation and force a placeholder factory for
 * `pattern_scripted` — exactly the placeholder module `AGENTS.md` §5 forbids. The
 * cost is that a missing registration is caught at load rather than at compile
 * time, which is why {@link createBehaviourRegistry} checks coverage explicitly
 * and why a test asserts both directions.
 */

import { ENEMY_BEHAVIOUR_IDS, type EnemyBehaviourId } from "@/content/keys";
import type { EnemyDef } from "@/content/enemies";
import type { BehaviourFactory } from "./behaviour";
import { makePursueMelee } from "./pursue-melee";
import { makeKiteRanged } from "./kite-ranged";
import { makeRushDetonate } from "./rush-detonate";
import { makeFleeLowHp } from "./flee-low-hp";

/**
 * The behaviour ids the MVP implements — the ones `06` §2.3's five archetypes
 * actually reference. The complement of this list within `ENEMY_BEHAVIOUR_IDS` is
 * the intentionally-unregistered set (`pattern_scripted`), so the two are derived
 * from one source rather than restated.
 */
export const IMPLEMENTED_BEHAVIOUR_IDS: readonly EnemyBehaviourId[] = [
  "pursue_melee",
  "kite_ranged",
  "rush_detonate",
  "flee_low_hp",
];

/**
 * The registered factories, keyed by behaviour id (`06` §3.2). Built from an
 * explicit entry list so the registration is one line per module, and frozen so a
 * consumer cannot register after construction.
 */
const REGISTERED: readonly (readonly [EnemyBehaviourId, BehaviourFactory])[] = [
  ["pursue_melee", makePursueMelee],
  ["kite_ranged", makeKiteRanged],
  ["rush_detonate", makeRushDetonate],
  ["flee_low_hp", makeFleeLowHp],
];

/** The behaviour registry: the lookup a consumer uses (`06` §3.2). */
export interface BehaviourRegistry {
  /** Resolve the factory for an id, or `undefined` when unregistered (`R-18.16`). */
  factoryFor(id: EnemyBehaviourId): BehaviourFactory | undefined;
  /** Whether an id has a registered factory. */
  has(id: EnemyBehaviourId): boolean;
  /** The registered ids, for coverage assertions. */
  registeredIds(): readonly EnemyBehaviourId[];
}

/**
 * Build the behaviour registry from a factory entry list. Missing registrations
 * are checked at the **value** level as well as by construction, because a list
 * assembled dynamically can carry a hole the compiler cannot see; a named error
 * is worth more than an `undefined is not a function` at think time
 * (`AGENTS.md` §4's diagnostics policy).
 *
 * The check is *not* "every `EnemyBehaviourId` has a factory" — that would
 * require the `pattern_scripted` placeholder this design rejects. It is: every id
 * this registry claims to implement has a real function, and every registered
 * entry is a member of the key union.
 */
export function createBehaviourRegistry(
  entries: readonly (readonly [EnemyBehaviourId, BehaviourFactory])[] = REGISTERED,
): BehaviourRegistry {
  const table = new Map<EnemyBehaviourId, BehaviourFactory>();
  for (const [id, factory] of entries) {
    if (typeof factory !== "function") {
      throw new Error(
        `BehaviourRegistry: entry "${id}" has no factory function — a registered behaviour id must resolve to a factory (06 §3.2, R-11.3).`,
      );
    }
    if (!ENEMY_BEHAVIOUR_IDS.includes(id)) {
      throw new Error(
        `BehaviourRegistry: "${id}" is not a member of EnemyBehaviourId — a registry may only key on the declared vocabulary (content/keys, 06 §3.2).`,
      );
    }
    table.set(id, factory);
  }

  const frozen = new Map(table);

  return {
    factoryFor(id: EnemyBehaviourId): BehaviourFactory | undefined {
      return frozen.get(id);
    },
    has(id: EnemyBehaviourId): boolean {
      return frozen.has(id);
    },
    registeredIds(): readonly EnemyBehaviourId[] {
      return [...frozen.keys()];
    },
  };
}

/**
 * The production registry. Built once at module load from the registered entry
 * list; `Map`-keyed so a lookup never depends on iteration order
 * (`AGENTS.md` §4).
 */
export const BEHAVIOURS: BehaviourRegistry = createBehaviourRegistry();

/**
 * Resolve a behaviour factory for `id`, or throw a named error. A consumer that
 * holds a {@link BehaviourRegistry} uses this instead of indexing a table
 * directly, so a missing id is a diagnostic rather than a silent `undefined`
 * (`AGENTS.md` §4). The message names the id **and** the rule, so a record that
 * references a post-MVP module is reported by name rather than as a crash.
 */
export function behaviourFactoryFor(
  registry: BehaviourRegistry,
  id: EnemyBehaviourId,
): BehaviourFactory {
  const factory = registry.factoryFor(id);
  if (factory === undefined) {
    throw new Error(
      `BehaviourRegistry: no factory registered for behaviour "${id}" — R-11.3 declares it but M4 implements only the modules with an MVP consumer; a record naming an unimplemented module is a content validation error (R-18.16).`,
    );
  }
  return factory;
}

/** One unresolved behaviour reference: the rule's own diagnostic shape (`AGENTS.md` §4). */
export interface BehaviourRefIssue {
  /** The enemy record id the bad reference came from. */
  readonly enemyDefId: string;
  /** The offending behaviour key, verbatim. */
  readonly field: string;
  /** The rule ID the reference violates. */
  readonly ruleId: string;
  /** Human-readable explanation, naming the key. */
  readonly message: string;
}

/**
 * Validate every behaviour reference in an enemy catalogue against a registry
 * (`R-18.16`, `06` §3.2). **This is the load-time gate the "fail by name" rule
 * requires**: a record whose `behaviours[].key` has no registered factory yields
 * an issue naming that key, rather than surviving to a runtime branch.
 *
 * Returns every issue rather than the first, so one run reports all broken
 * records (`AGENTS.md` §4: the diagnostic is the product). An empty array means
 * the catalogue resolves.
 */
export function validateBehaviourRefs(
  defs: readonly EnemyDef[],
  registry: BehaviourRegistry = BEHAVIOURS,
): readonly BehaviourRefIssue[] {
  const issues: BehaviourRefIssue[] = [];
  for (const def of defs) {
    for (const ref of def.behaviours) {
      if (!registry.has(ref.key)) {
        issues.push({
          enemyDefId: def.id,
          field: `behaviours[].key`,
          ruleId: "R-18.16",
          message: `enemy "${def.id}" references behaviour "${ref.key}", which has no registered factory — a missing behaviour module reference is a content validation error caught at load, never a runtime branch (R-18.16, R-11.3).`,
        });
      }
    }
  }
  return issues;
}
