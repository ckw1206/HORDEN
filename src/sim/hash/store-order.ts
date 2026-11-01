/**
 * `sim/hash/store-order` — the frozen store order the `R-16.5` fold visits, and
 * the `HashStoreName` union it derives. This is a **leaf** module: it imports
 * only `@/sim/ecs`, never `sim/bootstrap`, so `sim/combat` can import the type
 * without a cycle (`hash → bootstrap → combat → hash`), which is what lets the
 * store set constrain itself against the fold order as a **compile error**
 * (task 50, Part 2).
 *
 * **Order is explicit, never key order** (`AGENTS.md` §4). `HASH_STORE_ORDER`
 * is a literal array, not `Object.keys` of a map, and store state is folded in
 * that order; entity indices inside a store are folded in ascending order by the
 * store iterators (`sim/ecs/stores`).
 *
 * **Why the array is not exhaustive over `StoreName`, and what replaces that.**
 * `02` §4.4 declares 21 stores, most of which are built by later milestones; the
 * fold order lists all 21, and `stateHash` skips the ones a world does not build.
 * The hole that leaves is the one task 50 closes: a store **built** into
 * `world.stores.byName` but absent from this array is silently unfolded
 * (`stateHash` looks up `byName.get(name)` per entry here). `HashStoreName` is
 * the element union of this array; `sim/combat/component-stores` types
 * `M2_STORE_KEYING` against it, so a built store missing from this order is a
 * **type error**, not a runtime surprise.
 */

import type { StoreName } from "@/sim/ecs";

/**
 * The store order the hash folds in: `02` §4.4's declaration order, top to
 * bottom. A literal array rather than a map's key order, because plain-object
 * key order is banned for order-sensitive results (`AGENTS.md` §4).
 */
export const HASH_STORE_ORDER = [
  "Transform",
  "Velocity",
  "Health",
  "Player",
  "Enemy",
  "Boss",
  "Target",
  "Movement",
  "AbilityInstance",
  "Projectile",
  "Lifetime",
  "ExperiencePickup",
  "StatusEffects",
  "RenderReference",
  "SpawnAnchorRef",
  "HazardVolume",
  "Portal",
  "Summon",
  "Invulnerability",
  "KnockbackState",
  "RewardTag",
] as const satisfies readonly StoreName[];

/**
 * Every store name the fold visits (the element union of
 * {@link HASH_STORE_ORDER}). A store the world builds must be one of these, or
 * the fold never looks it up — enforced at compile time where the store is
 * registered (`sim/combat/component-stores`).
 */
export type HashStoreName = (typeof HASH_STORE_ORDER)[number];
