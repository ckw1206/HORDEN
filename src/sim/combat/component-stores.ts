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
 * **Scope.** The stores M2 owns are built here — `Health` (task 22),
 * `Projectile` (task 25) and `StatusEffects` (task 24) — plus `Summon`, added by
 * M3 task 50 (`R-5.16`; `02` §4.4 declares it here rather than in `sim/abilities`,
 * so its state is in `world.stores.byName` and the `R-16.5` hash folds it). The
 * remaining 17 stores belong to later milestones; they are added by extending
 * this map, without changing the mechanism (`AGENTS.md` §5: do not implement
 * later phases early). The keys are `02` §4.4's store names, which are also
 * `HASH_STORE_ORDER`'s.
 *
 * **Determinism (`AGENTS.md` §4).** The `R-16.5` fold reads stores in the fixed
 * `HASH_STORE_ORDER`, not this map's insertion order; each store iterates
 * ascending entity index (`R-2.11`, `R-16.4`). No wall clock, no unseeded
 * randomness, no key-order result.
 */

import { HealthStore } from "./health-store";
import { ProjectileStore } from "./projectile-store";
import { StatusStore } from "./status-store";
import { SummonStore } from "./summon-store";
// `sim/boss` is a sibling L2 subtree, and `sim/combat` already imports across
// subtrees (`sim/systems/**` imports both). The dependency is one-directional —
// `sim/boss` never imports this module — so it creates no cycle; `BossStore`
// itself imports only `sim/boss/*` and `core/ecs` leaves.
import { BossStore } from "../boss/boss-store";
// M6 B2: the `Enemy` store `02` §4.4 declares. Declared beside the other stores
// this subtree owns; its writer is `sim/spawn`'s drain, which imports the store
// through `world.stores.byName` rather than through this module.
import { EnemyStore } from "./enemy-store";
// M6-CAPABILITY: the `Player` store `02` §4.4 declares. Declared beside the other
// stores this subtree owns; its writer is `sim/player/player-entity`, which reads
// the store through `world.stores.byName` rather than through this module.
import { PlayerStore } from "./player-store";
import { TargetStore } from "./target-store";
// task-15 Seam 1: the `Transform` store `02` §4.4 declares and §7.4.1 marks
// `=hashed`. Declared beside the other stores this subtree owns; its writers are
// `sim/spawn`'s drain and `sim/player/player-entity`, both of which read the store
// through `world.stores.byName` rather than through this module.
import { TransformStore } from "./transform-store";
import { idx, type EntityHandle } from "@/core/ecs";
import type { StoreRelease } from "../ecs/entity";
import type { HashStoreName } from "../hash/store-order";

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
 * `"entity-index"` entries must equal {@link PER_ENTITY_STORES} (checked by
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
  Summon: "entity-index",
  // M5-T8 (F1): the `Boss` store `02` §4.4 declares and §7.4.1 marks `=hashed`.
  // Handle-keyed by design (AoS), which is why its release compares the handle
  // generation (`BossStore.remove`) rather than a bare slot index.
  Boss: "entity-index",
  // M6 B2: the `Enemy` store `02` §4.4 declares and §7.4.1 marks `=hashed`.
  // Entity-index keyed, so a freed slot must release it or a recycled slot
  // inherits the dead enemy's archetype/tier and the AI steers the wrong creature.
  Enemy: "entity-index",
  // M6-CAPABILITY: the `Player` store `02` §4.4 declares and §7.4.1 marks
  // `=hashed`. Entity-index keyed for the same mechanism reason as `Enemy`: a
  // recycled slot must not inherit the player's controller/dash state.
  Player: "entity-index",
  // task-15 Seam 1: the `Transform` store `02` §4.4 declares and §7.4.1 marks
  // `=hashed`. Entity-index keyed for the same mechanism reason as `Enemy` and
  // `Player`: a recycled slot must not inherit the dead entity's position, or the
  // AI steers and the `R-16.5` fold hashes a creature that is not there.
  Transform: "entity-index",
  // M7: the `Target` store `02` §4.4 declares and §7.4.1 marks `=hashed`
  // (`targetHandle`, `lockedAt`). Keyed by the **requester's** slot, so a recycled
  // slot must not inherit a stale target — otherwise an ability fires at whatever
  // now occupies that index, or at a handle whose generation has moved on
  // (`R-16.7`).
  Target: "entity-index",
} as const satisfies Record<string, StoreKeying>;

/**
 * **Task 50 Part 2 — the omission is a compile error, not a test failure.** A
 * store built into `world.stores.byName` but absent from `HASH_STORE_ORDER`
 * would never be looked up by the `R-16.5` fold (`stateHash` walks
 * `HASH_STORE_ORDER`), so its `=hashed` state would be a hash blind spot — the
 * third instance of the M3 side-channel defect this task closes. The conditional
 * below resolves to `true` only while **every** key of {@link M2_STORE_KEYING}
 * is a member of the fold order's element union ({@link HashStoreName}); add a
 * store to `M2_STORE_KEYING` that is not in `HASH_STORE_ORDER` and the
 * initialiser `true` no longer satisfies `never`, so the build fails. This is
 * the T49 mechanism (make the omission a type error) applied to the store set.
 */
type BuiltStoresAreFoldOrdered = keyof typeof M2_STORE_KEYING extends HashStoreName ? true : never;

/**
 * The value of the check above, exported so the compile-time assertion is a
 * consumed binding (a private one would be an unused-local error). It is `true`
 * only because {@link BuiltStoresAreFoldOrdered} resolved to `true`; it carries
 * no runtime meaning.
 */
export const BUILT_STORES_ARE_FOLD_ORDERED: BuiltStoresAreFoldOrdered = true;

/**
 * The minimal world shape {@link PER_ENTITY_STORES} needs: the store set by
 * `02` §4.4 name. Structural, and deliberately **not** `World` — `sim/bootstrap`
 * imports this module, so importing `World` back would create an import cycle
 * (`dependency-cruiser` `no-circular`).
 */
export interface StoreHost {
  /** The world's component stores, keyed by `02` §4.4 name. */
  readonly stores: { readonly byName: ReadonlyMap<string, unknown> };
}

/**
 * One per-entity (entity-index-keyed) store and how to release a handle from it.
 * The list is the **enumeration** T38 requires: every store a freed slot must be
 * released from is a row here, and {@link releaseEntityStores} walks it, so
 * adding a per-entity store means adding one row — not finding and editing every
 * slot-freeing path.
 */
export interface PerEntityStore {
  /** The `02` §4.4 store name (matches `world.stores.byName`'s key). */
  readonly name: string;
  /** Release `handle` from the store for `host`. */
  readonly remove: (host: StoreHost, handle: EntityHandle) => void;
}

/**
 * Every per-entity store released when a slot frees. These are the stores keyed
 * by entity **index**, which the generation bump in `EntityTable.free` cannot
 * protect (only handle-keyed state is generation-safe).
 *
 * - `Health` (`HealthStore`, `R-7.1`): index-keyed; a recycled slot would
 *   inherit the dead entity's health/shield/i-frame/death clocks.
 * - `StatusEffects` (`StatusStore`, `R-8.1`): index-keyed; T34's leak — a
 *   recycled slot inherited Burn/Poison/Slow.
 * - `Summon` (`SummonStore`, `R-5.16`): index-keyed; a recycled slot would
 *   inherit the dead summon's `ownerHandle`/`purpose`/lifetime (task 50 — the
 *   third instance of the M3 side-channel defect, closed).
 *
 * `Projectile` is **not** here: it is keyed by projectile-pool slot, not entity
 * index, and is released through `ProjectileStore.despawn` on the projectile's
 * own despawn path. Handle-keyed state (`TriggerBus.byOwner`) is generation-safe
 * and needs no release on this boundary.
 */
export const PER_ENTITY_STORES: readonly PerEntityStore[] = [
  {
    name: "Health",
    remove: (host, handle) => {
      (host.stores.byName.get("Health") as HealthStore | undefined)?.remove(handle);
    },
  },
  {
    name: "StatusEffects",
    remove: (host, handle) => {
      (host.stores.byName.get("StatusEffects") as StatusStore | undefined)?.remove(handle);
    },
  },
  {
    name: "Summon",
    remove: (host, handle) => {
      (host.stores.byName.get("Summon") as SummonStore | undefined)?.remove(handle);
    },
  },
  {
    // M5-T8 (F1): the boss encounter bound to a slot must be released when the
    // slot frees, or a recycled slot inherits the dead boss's FSM and the hash
    // reports a boss that is no longer there.
    name: "Boss",
    remove: (host, handle) => {
      (host.stores.byName.get("Boss") as BossStore | undefined)?.remove(handle);
    },
  },
  {
    // M6 B2: the `Enemy` row is entity-index keyed, so a recycled slot would
    // inherit the dead enemy's archetype, faction, anchor and tier — and the AI
    // and targeting rows would then steer and target the wrong creature.
    name: "Enemy",
    remove: (host, handle) => {
      (host.stores.byName.get("Enemy") as EnemyStore | undefined)?.remove(idx(handle));
    },
  },
  {
    // M6-CAPABILITY: the `Player` row is entity-index keyed, so a recycled slot
    // would inherit the player's controller/dash state. The player's own slot is
    // never freed in a live run; the row exists because the mechanism — not the
    // current caller — is what makes a freed slot safe (`R-7.7`, `R-8.1`).
    name: "Player",
    remove: (host, handle) => {
      (host.stores.byName.get("Player") as PlayerStore | undefined)?.remove(idx(handle));
    },
  },
  {
    // task-15 Seam 1: the `Transform` row is entity-index keyed, so a recycled
    // slot would inherit the dead entity's position and rotation. Unlike the
    // `Player` row this is reached in a live run — every enemy death frees a slot
    // the next spawn recycles (`R-7.7`, `R-8.1`).
    name: "Transform",
    remove: (host, handle) => {
      (host.stores.byName.get("Transform") as TransformStore | undefined)?.remove(idx(handle));
    },
  },
  {
    // M7: the `Target` row is keyed by the *requester's* slot, so a recycled slot
    // would inherit a stale `targetHandle` and an ability would fire at whatever now
    // occupies that index — or at a handle whose generation has moved on (`R-16.7`).
    // Reached in a live run for the same reason `Transform` is: every enemy death
    // frees a slot the next spawn recycles (`R-7.7`, `R-8.1`).
    //
    // This is the release half of the defect `target-store.ts` documents: a declared
    // store that nobody built is invisible to the hash, and a built store that
    // nobody releases is worse — it outlives the entity it describes.
    name: "Target",
    remove: (host, handle) => {
      (host.stores.byName.get("Target") as TargetStore | undefined)?.remove(idx(handle));
    },
  },
];

/**
 * Release `handle` from **every** per-entity store ({@link PER_ENTITY_STORES}).
 * Idempotent: a store with no record for the handle is a no-op.
 */
export function releaseEntityStores(host: StoreHost, handle: EntityHandle): void {
  for (let i = 0; i < PER_ENTITY_STORES.length; i += 1) {
    PER_ENTITY_STORES[i]!.remove(host, handle);
  }
}

/**
 * The {@link StoreRelease} a world's `EntityTable` is constructed with (T40): it
 * releases every per-entity store ({@link releaseEntityStores}) and is run by
 * `EntityTable.free` itself, so freeing a slot **is** releasing. The world is
 * read lazily — the table is built while the world is still being assembled, but
 * the release runs only later, during a tick.
 */
export function storeReleaseForWorld(getWorld: () => StoreHost): StoreRelease {
  return (handle: EntityHandle) => releaseEntityStores(getWorld(), handle);
}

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
    ["Summon", new SummonStore()],
    // M5-T8 (F1): the `Boss` store. Before this, `Boss` was declared `=hashed`
    // in `HASHED_FIELDS` and named in `HASH_STORE_ORDER` while **no store
    // existed**, and `stateHash` skipped the missing store silently — so a
    // whole-run `R-16.5` hash covered none of the boss FSM, and an M5 Classic run
    // (which ends at the final boss) hashed as if the boss were not there.
    ["Boss", new BossStore()],
    // M6 B2: the `Enemy` store. Before this, `Enemy` was declared `=hashed` in
    // `HASHED_FIELDS` and named in `HASH_STORE_ORDER` while **no store existed**
    // and no writer existed either (`store-construction.ts` classified it `owed`
    // with "R-11.14 unreachable, F2"). The spawn drain is that writer; with the
    // store built, the fold covers the archetype, faction, anchor and tier the AI,
    // targeting and cull rows read on future ticks.
    ["Enemy", new EnemyStore()],
    // M7: the `Target` store. Before this, `Target` was declared `=hashed` in
    // `HASHED_FIELDS` and named in `HASH_STORE_ORDER` while **no store existed** —
    // `store-construction.ts` classified it `owed` with "AI think cadence — no
    // writer yet", and `stateHash` **skips a missing store silently**, so nothing
    // failed. The reason had expired: `TargetingSystem` (order 600) writes it and
    // `sim/abilities` fills the `sim.targetRequests` channel it drains. Without the
    // store, `writeTarget` returned early on `undefined`, so the targeting pass
    // computed a correct target and **discarded it every tick**, and
    // `AbilitySystem`'s `hasResolvedTarget` reported no target forever. Measured:
    // `targetRequests.length` 0 → 1 with zero projectiles spawned, because the
    // answer was thrown away between the two.
    ["Target", new TargetStore()],
    // M6-CAPABILITY: the `Player` store. Before this, `Player` was declared
    // `=hashed` in `HASHED_FIELDS` and named in `HASH_STORE_ORDER` while **no
    // store existed** and no writer existed either (`store-construction.ts`
    // classified it `owed` with "entity system — no writer yet"). The player
    // entity bootstrap is that writer; with the store built, the fold covers the
    // controller/dash/coyote/buffer state the movement path reads on future ticks.
    ["Player", new PlayerStore()],
    // task-15 Seam 1: the `Transform` store. Before this, `Transform` was declared
    // `=hashed` in `HASHED_FIELDS` (`["pos","rotY"]`) and named in
    // `HASH_STORE_ORDER` while **no store existed** and no writer existed either
    // (`store-construction.ts` classified it `owed` with "entity system — no writer
    // yet"). The spawn drain and the player bootstrap are those writers; with the
    // store built, the fold covers the position and rotation that drive movement,
    // collision and targeting on future ticks (`02` §7.4.1's `=hashed` reason).
    //
    // Seam 1 of three: with this store present the AI-record count is **still 0**,
    // because `attachEnemy` has no production caller. This comment does not claim
    // otherwise (`M7-KICKOFF` §2).
    ["Transform", new TransformStore()],
  ]);
}
