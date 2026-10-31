/**
 * `sim/combat/component-stores` — the M2 component-store set, built once per
 * `World` and published through `world.stores.byName` at construction
 * (`02` §2.2's `stores` row, §4.4; `02` line 745: "`read` returns typed views
 * over **the same SoA stores the systems use**").
 *
 * **Why this module exists.** Before task 28 the three M2 combat stores lived in
 * per-system `WeakMap`s and `world.stores.byName` was constructed empty in
 * production. The `R-16.5` fold iterates `HASH_STORE_ORDER` and reads
 * `world.stores.byName`, so it folded **zero** component state: two runs could
 * diverge in any combat store and the hash would not notice (`02` §7.4's "a store
 * that affects a future tick but is not hashed lets two runs diverge while the
 * replay test still passes"). Here the world owns the one store set and every
 * system reaches the same instances through it.
 *
 * **Scope.** Only the stores M2 owns are built — `Health` (task 22),
 * `Projectile` (task 25) and `StatusEffects` (task 24). The remaining 18 stores
 * belong to later milestones; they are added by extending this map, without
 * changing the mechanism (`AGENTS.md` §5: do not implement later phases early).
 * The keys are `02` §4.4's store names, which are also `HASH_STORE_ORDER`'s.
 *
 * **Determinism (`AGENTS.md` §4).** The `R-16.5` fold reads stores in the fixed
 * `HASH_STORE_ORDER`, not this map's insertion order; each store iterates
 * ascending entity index (`R-2.11`, `R-16.4`). No wall clock, no unseeded
 * randomness, no key-order result.
 */

import { HealthStore } from "./health-store";
import { ProjectileStore } from "./projectile-store";
import { StatusStore } from "./status-store";

/**
 * How a store in `world.stores.byName` is keyed, which decides whether freeing
 * an entity slot must release it (T38 Fix 2's per-store enumeration).
 *
 * - `"entity-index"` — keyed by entity **slot index**. A freed slot is recycled
 *   to the next occupant at the same index, so the store **must** be released on
 *   every slot-freeing path; an entity-index store that is not is a cross-entity
 *   leak (`R-7.7`, `R-8.1`).
 * - `"pool-slot"` — keyed by a pool slot (projectile/zone/instance), released on
 *   that object's own despawn path, not on entity-slot freeing.
 * - `"transient"` — rebuilt or emptied within the tick; holds no per-entity state
 *   across a slot free.
 *
 * Every key of {@link createM2ComponentStores} must appear here, and the
 * `"entity-index"` entries must equal `PER_ENTITY_STORES` in
 * `sim/systems/cleanup-system` (checked by
 * `tests/unit/combat/status-despawn-lifecycle.test.ts`). Adding a store to the
 * world therefore forces a conscious classification — the "path added later
 * without a release" this task exists to catch.
 */
export type StoreKeying = "entity-index" | "pool-slot" | "transient";

/** The keying of every store the M2 world builds (see {@link StoreKeying}). */
export const M2_STORE_KEYING = {
  Health: "entity-index",
  StatusEffects: "entity-index",
  Projectile: "pool-slot",
} as const satisfies Record<string, StoreKeying>;

/**
 * Build the M2 component stores keyed by their `02` §4.4 name. The systems read
 * these instances through `world.stores.byName` and the `R-16.5` fold reads the
 * same instances, so no component store is invisible to the hash (task 28;
 * `02` line 745).
 */
export function createM2ComponentStores(): Map<string, unknown> {
  return new Map<string, unknown>([
    ["Health", new HealthStore()],
    ["Projectile", new ProjectileStore()],
    ["StatusEffects", new StatusStore()],
  ]);
}
