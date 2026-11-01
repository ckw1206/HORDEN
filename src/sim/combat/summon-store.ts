/**
 * `sim/combat/summon-store` — `R-5.16`'s summon state as the `Summon` component
 * store `02` §4.4 declares: **SoA, entity-index-keyed**, published through
 * `world.stores.byName` and therefore folded by the `R-16.5` hash.
 *
 * **Why a store and not a registry (task 50).** Task 46 first built the summon
 * lifecycle as a **handle-keyed `Map`** in `sim/abilities/summon` and reported
 * that the state was not hashed. That was the right call at the time — the store
 * belongs here, in `sim/combat/**`, outside T46's scope — but it left the third
 * instance of one M3 defect open: **state the design requires in the hash, held
 * in a side channel the hash cannot see.** `02` §4.4 line 255 declares `Summon`
 * as an entity-index-keyed store in `world.stores.byName`, and `02` §7.4.1 marks
 * it `=hashed` for `ownerHandle` and `purpose` (line 440: *"`purpose` selects the
 * summon's behaviour branch and `ownerHandle` re-binds it to its owner on future
 * ticks (R-5.16) … the same reason `Enemy` is hashed"*). Two sources of truth for
 * one value is the defect M2 spent four rounds on, so the handle-keyed registry
 * is **removed**, not supplemented.
 *
 * **Keying and release.** Entity-index keying means a freed slot is recycled to
 * the next occupant at the same index, so the store **must** be released on every
 * slot-freeing path. It is registered in `PER_ENTITY_STORES`
 * (`sim/combat/component-stores`) and released by `EntityTable.free` (M2 T40) —
 * the normal free path, never a second one.
 *
 * **`purpose`.** `02` §4.4 names the row `(ownerHandle, purpose)`. `purpose` is
 * the summon's behaviour branch — the ability it fires (`R-5.16`'s "its own
 * ability"). T46 modelled this as `abilityDefId` plus a `targetFilter`; the
 * target filter is a constant of the summon type (`R-5.16` fixes `enemy`) and so
 * lives in `SUMMON_TARGET_FILTER`, and the behaviour branch is the single
 * `purpose` field the design names. `lifetimeRemainingTicks` is the `R-5.16`
 * lifetime; `02` §4.4 line 248 gives `Lifetime` as its long-term home ("One
 * scalar swept every tick for projectiles/orbs/effects/summons"), but that store
 * is not built yet, so the lifetime rides on the summon row and is **not** in
 * `HASHED_FIELDS.Summon` (the design hashes only `ownerHandle` and `purpose`).
 *
 * **Determinism (`AGENTS.md` §4, `R-16.4`).** Rows live in a plain array kept in
 * **ascending entity-index order**, never a `Map`/`Set` iterated for an outcome.
 * Order-sensitive operations (the cap's "oldest", expiry's firing order) walk an
 * explicit spawn-order array whose order is insertion order by construction. No
 * wall clock, no unseeded randomness, no allocation on the hot path.
 */

import { idx, type EntityHandle } from "@/core/ecs";
import type { AbilityDefId } from "@/core/ids";
import { COLLISION_LAYER } from "./collision";
import { SUMMON_MAX_ACTIVE } from "@/content/abilities";

/**
 * `R-5.16` — a summon's target filter. The rule fixes `enemy`: a summon's own
 * ability targets enemies of the player, of which the summon is an ally.
 */
export type SummonTargetFilter = "enemy";

/** The one target filter a summon carries (`R-5.16`). */
export const SUMMON_TARGET_FILTER: SummonTargetFilter = "enemy";

/**
 * `R-5.16` — the summon's faction marker. A summon sits on `LAYER_ENEMY`
 * (enemies collide with it, and its own ability resolves as an enemy-layer
 * actor) but is **player-owned**: the `owner` discriminates its allegiance from
 * a hostile enemy, which is what routes its damage to enemies and not the
 * player.
 */
export interface SummonFaction {
  /** Always the `LAYER_ENEMY` bit (`R-5.16`); enemies collide with it. */
  readonly layer: number;
  /** The side the summon fights for — always the player (`R-5.16`). */
  readonly owner: "player";
}

/** The one `LAYER_ENEMY`/player-owned faction a summon carries (`R-5.16`). */
export const SUMMON_FACTION: SummonFaction = {
  layer: COLLISION_LAYER.ENEMY,
  owner: "player",
};

/**
 * The `02` §4.4 `Summon` row: the two fields the design declares (`ownerHandle`,
 * `purpose`) plus the `R-5.16` lifetime. The fold reads only the fields
 * `HASHED_FIELDS.Summon` names (`ownerHandle`, `purpose`); the lifetime is
 * lifecycle state with no other built home yet.
 */
export interface SummonRow {
  /** The player entity the summon belongs to (`R-5.16`); re-binds it each tick. */
  readonly ownerHandle: EntityHandle;
  /** The summon's behaviour branch (`R-5.16`): the `AbilityDef` id it fires. */
  readonly purpose: AbilityDefId;
  /** `R-5.16` — ticks remaining before the summon despawns; `0` means expired. */
  lifetimeRemainingTicks: number;
}

/** What {@link SummonStore.spawn} takes to create a summon row (`R-5.16`). */
export interface SummonSpec {
  readonly ownerHandle: EntityHandle;
  readonly summonHandle: EntityHandle;
  readonly purpose: AbilityDefId;
  readonly lifetimeTicks: number;
}

/** One occupied entity slot and its summon row. */
interface SummonEntry {
  readonly index: number;
  readonly handle: EntityHandle;
  readonly row: SummonRow;
}

/**
 * The shared empty result `tickLifetimes` returns when no summon is live — a
 * module-level frozen array, so the common summonless tick allocates nothing
 * (`AGENTS.md` §4). Frozen so a caller cannot mutate the shared instance.
 */
const NO_EXPIRED_SUMMONS: readonly EntityHandle[] = Object.freeze([]) as readonly EntityHandle[];

/**
 * The per-world summon state (`R-5.16`). One instance per world, published as
 * `world.stores.byName.get("Summon")`; the ability system and the `R-16.5` fold
 * read the same instance.
 */
export class SummonStore {
  private entries: SummonEntry[] = [];
  /** Handles in spawn order, oldest first. May hold handles already released. */
  private spawnOrder: EntityHandle[] = [];

  /**
   * `R-5.16` — register a new summon. Enforces the active cap: when a spawn
   * would exceed `SUMMON_MAX_ACTIVE`, the **oldest** summon is evicted (returned
   * so the caller can queue its destruction). Returns the evicted handle, or
   * `null` when the cap was not exceeded.
   */
  spawn(spec: SummonSpec): EntityHandle | null {
    const evicted = this.liveCount() >= SUMMON_MAX_ACTIVE ? this.oldestLive() : null;
    if (evicted !== null) this.remove(evicted);

    const row: SummonRow = {
      ownerHandle: spec.ownerHandle,
      purpose: spec.purpose,
      lifetimeRemainingTicks: spec.lifetimeTicks,
    };
    const entry: SummonEntry = { index: idx(spec.summonHandle), handle: spec.summonHandle, row };
    // Insert keeping ascending entity-index order (deterministic traversal, R-16.4).
    let at = 0;
    while (at < this.entries.length && this.entries[at]!.index < entry.index) at += 1;
    this.entries.splice(at, 0, entry);
    this.spawnOrder.push(spec.summonHandle);
    return evicted;
  }

  /** The live summon row for `handle`, or `undefined`. */
  peek(handle: EntityHandle): SummonRow | undefined {
    const at = this.findIndex(idx(handle));
    return at >= 0 ? this.entries[at]!.row : undefined;
  }

  /** Whether `handle` is a live summon. */
  has(handle: EntityHandle): boolean {
    return this.findIndex(idx(handle)) >= 0;
  }

  /**
   * `R-5.16` — drop `handle`'s row. Called when a summon despawns for any
   * reason (lifetime expiry, death, or cap eviction), and by
   * `PER_ENTITY_STORES` when `EntityTable.free` reclaims the slot, so no
   * per-entity state outlives the entity. Idempotent; the prune of `spawnOrder`
   * keeps the index it needs.
   */
  remove(handle: EntityHandle): void {
    const at = this.findIndex(idx(handle));
    if (at >= 0) this.entries.splice(at, 1);
    const order = this.spawnOrder.indexOf(handle);
    if (order !== -1) this.spawnOrder.splice(order, 1);
  }

  /** The number of live summons (`R-5.16`'s cap is checked against this). */
  liveCount(): number {
    return this.entries.length;
  }

  /**
   * `R-5.16` — advance every live summon's lifetime by one tick and return the
   * handles whose lifetime just reached zero, **in spawn order** (oldest first).
   * The returned handles are released by the caller once their entities are
   * destroyed, so the store never holds an expired summon.
   *
   * **No allocation on the hot path (`AGENTS.md` §4).** `AbilitySystem` sweeps
   * summons every tick; a world with no summons (the common tick) must not
   * allocate. When nothing is live this returns {@link NO_EXPIRED_SUMMONS}, a
   * module-level frozen array, so the empty case allocates nothing — proven by
   * reference identity in `summon.test.ts`.
   */
  tickLifetimes(): readonly EntityHandle[] {
    if (this.spawnOrder.length === 0) return NO_EXPIRED_SUMMONS;
    const expired: EntityHandle[] = [];
    for (let i = 0; i < this.spawnOrder.length; i += 1) {
      const handle = this.spawnOrder[i]!;
      const at = this.findIndex(idx(handle));
      if (at < 0) continue;
      const row = this.entries[at]!.row;
      if (row.lifetimeRemainingTicks > 0) row.lifetimeRemainingTicks -= 1;
      if (row.lifetimeRemainingTicks === 0) expired.push(handle);
    }
    return expired;
  }

  /**
   * Occupied entity slot indices in ascending order (`R-2.11`, R-16.4). This is
   * the `{ slots(), get() }` shape the `R-16.5` fold reads
   * (`sim/hash/state-hash` `asHashableStore`), so the summon state the systems
   * write is the summon state the hash folds — one store, no split.
   */
  *slots(): Iterable<number> {
    for (let i = 0; i < this.entries.length; i += 1) yield this.entries[i]!.index;
  }

  /**
   * The `02` §4.4 `Summon` row for entity slot `index`, or `undefined` if the
   * slot holds no summon. The row carries the field names `02` §7.4.1 marks
   * `=hashed` (`ownerHandle`, `purpose`), so the fold reads the store by the
   * names the design declares.
   */
  get(index: number): SummonRow | undefined {
    const at = this.findIndex(index);
    return at >= 0 ? this.entries[at]!.row : undefined;
  }

  /** The oldest live summon, or `null`. Scans the spawn-order array. */
  private oldestLive(): EntityHandle | null {
    for (let i = 0; i < this.spawnOrder.length; i += 1) {
      const handle = this.spawnOrder[i]!;
      if (this.has(handle)) return handle;
    }
    return null;
  }

  private findIndex(index: number): number {
    for (let i = 0; i < this.entries.length; i += 1) {
      if (this.entries[i]!.index === index) return i;
    }
    return -1;
  }

  /**
   * Drop every row — run start and run reset. The spawn-order array is emptied
   * too, so no handle from a previous run survives (`R-5.16`).
   */
  clear(): void {
    this.entries = [];
    this.spawnOrder = [];
  }
}

/** The destroy-queue seam {@link expireSummons} needs (structural; `02` §4.3). */
export interface SummonDestroySink {
  /** `02` §4.3 — append a handle to the deferred-destruction queue. */
  destroy(handle: EntityHandle): void;
}

/**
 * `R-5.16` — advance every summon's lifetime one tick and destroy the expired
 * ones **through the normal free path**: each expired handle is appended to the
 * deferred-destruction queue (`02` §4.3), whose drain runs `EntityTable.free`
 * (the one release point).
 *
 * No second free path is added: the entity is freed by `CleanupSystem`'s drain
 * exactly as any other entity, and `EntityTable.free` releases the index-keyed
 * `Summon` store through `PER_ENTITY_STORES`. This function also drops each
 * expired row immediately (via `remove`) before queueing the destroy, so a slot
 * recycled mid-drain cannot read a stale summon.
 *
 * Returns the handles queued for destruction, in spawn order (oldest first).
 */
export function expireSummons(
  store: SummonStore,
  sink: SummonDestroySink,
): readonly EntityHandle[] {
  const expired = store.tickLifetimes();
  for (let i = 0; i < expired.length; i += 1) {
    store.remove(expired[i]!);
    sink.destroy(expired[i]!);
  }
  return expired;
}
