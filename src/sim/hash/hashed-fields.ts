/**
 * `sim/hash/hashed-fields` — the `=hashed` marking mechanism `02` §7.4 owns, and
 * the frozen store order the hash folds in.
 *
 * **Deferred item 1's documented default.** `02` §7.4's closing note says the
 * `=hashed` marking mechanism is Deferred item 1, with the documented default "a
 * parallel `hashedFields` manifest per store". This module *is* that manifest:
 * one explicit field list per store, matching `02` §7.4.1's store-by-store table
 * (21 of 21 stores, none unclassified). The design's alternative (a decorator or
 * codegen) is not implemented; the default is honoured so the mechanism is not
 * left undecided (`AGENTS.md` §8).
 *
 * **`02` §7.4 is the owner of the list** (`AGENTS.md` §1). A store added to
 * `02` §4.4 *must* be given a row here in the same change — an unclassified
 * store is a hash blind spot by default. The `HASHED_FIELDS` map is exhaustive
 * over `StoreName` (TypeScript's `satisfies` makes a missing store a type
 * error), so a new store cannot land without a decision.
 *
 * **Order is explicit, never key order** (`AGENTS.md` §4). `HASH_STORE_ORDER`
 * is a literal array, not `Object.keys` of a map, and store state is folded in
 * that order; entity indices inside a store are folded in ascending order by the
 * store iterators (`sim/ecs/stores`). The content version is folded as the seed
 * per `R-16.8`.
 */

import type { StoreName } from "@/sim/ecs";

/**
 * The store order the hash folds in: `02` §4.4's declaration order, top to
 * bottom. A literal array rather than a map's key order, because plain-object
 * key order is banned for order-sensitive results (`AGENTS.md` §4).
 */
export const HASH_STORE_ORDER: readonly StoreName[] = [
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
];

/**
 * The `=hashed` field list per store, from `02` §7.4.1. An empty array is a
 * deliberate **No** decision (the store contributes nothing to the hash);
 * a non-empty array names the fields that must change the digest.
 *
 * The field identifiers are the ones `02` §4.4 declares in each store's row and
 * `02` §7.4 marks `=hashed`. Interpolation buffers (`Transform.prevPos`/
 * `prevRotY`), cadence watermarks (`Target.lastThinkTick`) and static arena data
 * are excluded by `02` §7.4 and therefore absent below.
 */
export const HASHED_FIELDS = {
  Transform: ["pos", "rotY"],
  Velocity: ["vx", "vy", "vz", "grounded"],
  Health: ["health", "maxHealth", "shield", "shieldMax", "regen"],
  Player: ["controllerState", "dashState", "coyote", "buffer"],
  Enemy: ["archetypeId", "faction", "spawnAnchorIdx", "tier"],
  Boss: ["phaseFsmState", "phaseIndex", "moveIndex", "telegraphPhase"],
  Target: ["targetHandle", "lockedAt"],
  Movement: ["desiredDir"],
  AbilityInstance: ["cooldownLeft", "triggerKind"],
  Projectile: [
    "pos",
    "vel",
    "lifetime",
    "pierceRem",
    "homingTarget",
    "behaviorKind",
    "ballistic",
  ],
  Lifetime: ["remainingTicks"],
  ExperiencePickup: ["xpValue"],
  // `StatusEffects` hashes the inline instance array and its count (02 §7.4).
  StatusEffects: ["instances", "count"],
  RenderReference: [],
  SpawnAnchorRef: [],
  HazardVolume: ["tickTimer"],
  Portal: ["chargeTicks"],
  Summon: ["ownerHandle", "purpose"],
  Invulnerability: ["untilTick"],
  KnockbackState: ["immunityUntilTick"],
  RewardTag: ["essenceValue", "xpValue", "tier"],
} as const satisfies Record<StoreName, readonly string[]>;

/** The store names this manifest classifies. Exhaustive over `StoreName`. */
export type HashedStoreName = keyof typeof HASHED_FIELDS;

/**
 * The field names that must be `=hashed` for a store, or `undefined` if the
 * store has no manifest row (which cannot happen for a `StoreName`; the
 * signature keeps a string-keyed lookup honest).
 */
export function hashedFieldsFor(store: StoreName): readonly string[] {
  return HASHED_FIELDS[store];
}