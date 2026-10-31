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
 * diverge in any combat store and the hash would not notice (`02` §7.4's
 * "a store that affects a future tick but is not hashed lets two runs diverge
 * while the replay test still passes"). Here the world owns the one store set
 * and every system reaches the same instances through it.
 *
 * **Scope.** Only the stores M2 owns are built: `Health` (task 22),
 * `Projectile` (task 25) and `StatusEffects` (task 24). The remaining 18 stores
 * belong to later milestones; they are added by extending {@link M2_STORE_NAMES}
 * and the build step, without changing the mechanism (`AGENTS.md` §5: do not
 * implement later phases early).
 *
 * **Determinism (`AGENTS.md` §4).** The map's key set is a literal array, not
 * iteration-dependent; each store iterates ascending entity index (`R-2.11`,
 * `R-16.4`). No wall clock, no unseeded randomness, no key-order result.
 */

import type { HealthStore } from "./health-store";
import type { ProjectileStore } from "./projectile-store";
import type { StatusStore } from "./status-store";

/**
 * The store names this module keys `world.stores.byName` by. Literal strings so
 * the lookup key is a compile-time constant, not an interpolated value; they
 * match `02` §4.4's store names and `HASH_STORE_ORDER` (the `R-16.5` fold order).
 */
export const M2_STORE_NAMES = ["Health", "Projectile", "StatusEffects"] as const;

/** One of the M2 store names. */
export type M2StoreName = (typeof M2_STORE_NAMES)[number];

/**
 * The M2 store set: the concrete store instances a `World` owns, keyed by store
 * name. The three names are exactly `M2_STORE_NAMES`, so the map cannot silently
 * lose one.
 */
export interface M2ComponentStores {
  readonly Health: HealthStore;
  readonly Projectile: ProjectileStore;
  readonly StatusEffects: StatusStore;
}
