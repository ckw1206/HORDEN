/**
 * `core/ids` — branded id types (10-modules.md §3.1). The brand makes an id
 * nominal: a raw `string` or `number` is not assignable to it, so a handle can
 * never be passed where a def id is expected.
 *
 * `EntityHandle` is declared here because `core/ecs` (which may import
 * `core/ids`) re-exports it; declaring it in `ecs` too would give the same
 * cross-layer type two homes. See charter §2.2 / R-16.7 for its packed shape.
 */

/** Opaque packed entity handle: 32-bit index in the low bits, 16-bit generation above. */
export type EntityHandle = number & { readonly __brand: "EntityHandle" };

/** Branded string id for an ability definition record (`11`). */
export type AbilityDefId = string & { readonly __brand: "AbilityDefId" };

/** Branded string id for an enemy definition record (`06` §2). */
export type EnemyDefId = string & { readonly __brand: "EnemyDefId" };

/** Branded string id for an upgrade definition record (`04` §7). */
export type UpgradeDefId = string & { readonly __brand: "UpgradeDefId" };

/** Branded string id for a region definition record (`07` §2). */
export type RegionId = string & { readonly __brand: "RegionId" };

/** Branded string id for a creature definition record (`01` R-15.8). */
export type CreatureId = string & { readonly __brand: "CreatureId" };
