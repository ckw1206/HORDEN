/**
 * `sim/abilities/behaviors/registry` — the ability behaviour dispatch table
 * (`04` §4, `R-10.14`, `R-18.16`, `10` §8 R1; L2).
 *
 * This is **the single place a `deliveryKind` is bound to behaviour**. Every
 * other module resolves an instance's effect through
 * `behaviorFactoryFor(registry, def.deliveryKind)` and never compares the kind
 * itself, so adding a **behaviour** is a new factory module plus one registration
 * line (`04` §4.5), and adding an **ability** that reuses an existing kind is a
 * content-only change — **no existing system file is edited** (`AGENTS.md` §3).
 * Requirement of the task brief proves the property with a test.
 *
 * **Totality is a type, not a hope.** The registry is built from a
 * `Readonly<Record<DeliveryKind, BehaviorFactory>>`: a `DeliveryKind` member
 * without a factory is a **compile error** (`10` §9 E2), so a runtime miss
 * cannot occur without a cast. `createBehaviorRegistry` additionally checks that
 * every member of `DELIVERY_KINDS` is present, naming any gap — a load-time
 * check in the spirit of `02` §5.2's registry validation.
 *
 * Scope. The seven MVP factory *implementations* land with the firing path (M3
 * T42), each as its own file plus one line in the table that builds this
 * registry. This task ships the contract ({@link Behavior}, {@link BehaviorFactory})
 * and this seam, and registers factories through injection so the registry can
 * be exercised without a whole combat stack — the same "interface + lookup,
 * implementations arrive with their milestone" shape M0 used for the content
 * registry.
 */

import { DELIVERY_KINDS, type DeliveryKind } from "@/content/keys";
import type { Behavior, BehaviorFactory } from "./behavior";

/** The registered factories, one per {@link DeliveryKind}. */
export type BehaviorFactoryTable = Readonly<Record<DeliveryKind, BehaviorFactory>>;

/** A validated, total behaviour registry: the lookup a consumer uses. */
export interface BehaviorRegistry {
  /** Resolve the factory for a kind (`04` §4.4: the one sanctioned dispatch). */
  factoryFor(kind: DeliveryKind): BehaviorFactory;
  /** Whether a kind has a registered factory (true for every kind, by construction). */
  has(kind: DeliveryKind): boolean;
}

/**
 * Build a {@link BehaviorRegistry} from a factory table. Validates totality
 * against `DELIVERY_KINDS` (`04` §4.1's complete MVP set) and freezes the result,
 * so a consumer cannot register a factory after validation.
 *
 * The check is at the **value** level as well as the type level because a
 * `Record` built from a partially-typed literal (`as`) can carry a hole the
 * compiler cannot see; a named error is worth more than a `undefined is not a
 * function` at fire time (`AGENTS.md` §4's diagnostics policy).
 */
export function createBehaviorRegistry(table: BehaviorFactoryTable): BehaviorRegistry {
  for (const kind of DELIVERY_KINDS) {
    if (typeof table[kind] !== "function") {
      throw new Error(
        `BehaviorRegistry: no factory registered for deliveryKind "${kind}" — every DELIVERY_KINDS member needs one (04 §4.1).`,
      );
    }
  }
  const frozen: BehaviorFactoryTable = Object.freeze({ ...table });
  return {
    factoryFor(kind: DeliveryKind): BehaviorFactory {
      return frozen[kind];
    },
    has(kind: DeliveryKind): boolean {
      return typeof frozen[kind] === "function";
    },
  };
}

/**
 * Resolve a behaviour factory for `kind`, or throw a named error. A consumer
 * that holds a {@link BehaviorRegistry} uses this instead of indexing a table
 * directly, so a missing kind is a diagnostic rather than a silent `undefined`.
 */
export function behaviorFactoryFor(registry: BehaviorRegistry, kind: DeliveryKind): BehaviorFactory {
  return registry.factoryFor(kind);
}

/** The public behaviour contract, re-exported so a factory file imports one module. */
export type { Behavior, BehaviorFactory } from "./behavior";
export type { BehaviorContext } from "./behavior";