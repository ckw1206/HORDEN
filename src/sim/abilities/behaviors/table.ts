/**
 * `sim/abilities/behaviors/table` — the **production** behaviour table: the one
 * place each `DeliveryKind` is bound to the factory that implements it
 * (`04` §4.1/§4.5, `R-10.14`, `R-18.16`; L2).
 *
 * `registry.ts` owns the *seam* — the `Behavior`/`BehaviorFactory` contract, the
 * totality check and the lookup. This file owns the *contents*: the seven rows of
 * `04` §4.1's table. Splitting them is what lets the registry be exercised with a
 * stub table (its own tests do exactly that) while production resolves the real
 * factories, and it is why adding a behaviour is one file plus one line here.
 *
 * **State of the seven rows, measured — not all seven are implemented.** This is
 * stated up front rather than left for a reader to discover:
 *
 * | `deliveryKind` | state |
 * |---|---|
 * | `projectile` | **implemented** — `behaviors/projectile.ts` |
 * | `melee_arc`, `aoe_burst`, `aura`, `ground_zone`, `chain`, `summon` | **not implemented in this change** |
 *
 * **Why the six unshipped kinds get a throwing row and not a no-op.** `R-18.16`
 * says a missing behaviour module reference is *"a content validation error caught
 * at load, not a runtime branch"*, and `AGENTS.md` §5 forbids fake functionality.
 * A silent `() => ({ isReady: () => false, fire: () => 0, tick: () => {} })` row
 * would make an ability using one of those kinds **fire nothing while appearing to
 * work** — the exact "control that renders but does nothing" shape the rule
 * rejects, and the same failure this milestone has already paid for once (an
 * `AbilitySystem` that ticked cooldowns and spawned nothing, indistinguishable
 * from a working one by its own logs). A factory that **throws a named error**
 * naming the kind and the rule cannot be mistaken for a working behaviour: it is
 * loud, it is diagnostic, and it fails at the point of use rather than silently
 * simulating success.
 *
 * The table stays total over `DELIVERY_KINDS`, so `createBehaviorRegistry`'s
 * check still holds and a genuinely missing row is still a compile error.
 *
 * **Scope (`AGENTS.md` §5).** Implementing the other six behaviours — AoE shapes,
 * persistent zones, chaining, summons — is each its own task with its own rules
 * (`R-5.12`/`R-5.13`/`R-5.16`) and is deliberately not started here.
 */

import { DELIVERY_KINDS, type DeliveryKind } from "@/content/keys";
import type { BehaviorFactory } from "./behavior";
import type { BehaviorFactoryTable } from "./registry";
import { projectileBehaviorFactory } from "./projectile";

/**
 * The error a not-yet-implemented kind throws. Names the kind and the state, so
 * the diagnostic says what is missing rather than "not a function"
 * (`AGENTS.md` §4's diagnostics policy).
 */
function notImplemented(kind: DeliveryKind): BehaviorFactory {
  return () => {
    throw new Error(
      `sim/abilities: deliveryKind "${kind}" has no behaviour implementation yet (04 §4.1). ` +
        `Only "projectile" is implemented; the other six kinds are unshipped in this change. ` +
        `An ability using "${kind}" cannot fire — this is a named gap, not a silent no-op.`,
    );
  };
}

/** The delivery kinds with a real behaviour implementation, in `04` §4.1 order. */
export const IMPLEMENTED_DELIVERY_KINDS: readonly DeliveryKind[] = ["projectile"];

/**
 * The production table. Built by explicit assignment over {@link DELIVERY_KINDS}
 * so every declared kind has a row by construction (a new member is a compile
 * error until it is handled here, `10` §9 E2).
 */
export const PRODUCTION_BEHAVIOR_TABLE: BehaviorFactoryTable = buildTable();

function buildTable(): BehaviorFactoryTable {
  const rows: Partial<Record<DeliveryKind, BehaviorFactory>> = {};
  for (const kind of DELIVERY_KINDS) {
    rows[kind] = kind === "projectile" ? projectileBehaviorFactory : notImplemented(kind);
  }
  return rows as BehaviorFactoryTable;
}

/**
 * Whether a kind has a real implementation, as opposed to the throwing
 * placeholder. A caller that must not fire an unimplemented kind (the armed
 * `AbilitySystem`) asks this rather than comparing kind strings itself
 * (`AGENTS.md` §3: no branch on a content kind outside its registry).
 */
export function deliveryKindIsImplemented(kind: DeliveryKind): boolean {
  for (let i = 0; i < IMPLEMENTED_DELIVERY_KINDS.length; i += 1) {
    if (IMPLEMENTED_DELIVERY_KINDS[i] === kind) return true;
  }
  return false;
}
