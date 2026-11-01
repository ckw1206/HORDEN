/**
 * `sim/abilities/summon` — `R-5.16`'s summon lifecycle: a player-owned
 * `LAYER_ENEMY` entity with a lifetime, its own ability and an `enemy` target
 * filter, capped at `SUMMON_MAX_ACTIVE` with oldest-replacement.
 *
 * **Where the state lives, and why it is handle-keyed.** A summon is an ECS
 * entity (`R-5.16`), so it has a generation-checked {@link EntityHandle}. Its
 * per-entity state is keyed here **by handle**, not by slot index — the same
 * choice `sim/combat`'s `TriggerBus.byOwner` makes, and for the same reason:
 * handle-keyed state is **generation-safe**. A freed slot is recycled to the
 * next occupant with a bumped generation (`EntityTable.free`, `R-16.7`), so a
 * stale handle can never read the previous occupant's summon row. That is what
 * satisfies the brief's store-release discipline *by construction* rather than
 * by a remembered release: there is no index-keyed summon row to leak, so no
 * second free path is introduced (`EntityTable.free` already releases the
 * index-keyed `Health`/`StatusEffects` stores for every summon entity).
 *
 * **Determinism (`AGENTS.md` §4).** The registry is a `Map` read/written only
 * by `get`/`set`/`delete`/`has` — never iterated for an order-sensitive result.
 * Order-sensitive operations (the cap's "oldest", expiry's firing order) walk an
 * explicit **spawn-order array**, whose order is insertion order by
 * construction, not `Map` key order. No wall clock, no unseeded randomness, no
 * allocation on the tick path.
 */

import type { AbilityDefId } from "@/core/ids";
import type { EntityHandle } from "@/core/ecs";
import { COLLISION_LAYER } from "@/sim/combat";
import { SUMMON_MAX_ACTIVE } from "@/content/abilities";

/**
 * `R-5.16` — a summon's target filter. The rule fixes `enemy`; a summon's own
 * ability targets enemies of the player, of which the summon is an ally.
 */
export type SummonTargetFilter = "enemy";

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
 * One live summon's per-entity state (`R-5.16`). Keyed by the summon entity's
 * handle in the {@link SummonRegistry}.
 */
export interface SummonState {
  /** The player entity the summon belongs to (`R-5.16`); re-binds it each tick. */
  readonly ownerHandle: EntityHandle;
  /** The summon's own ability (`R-5.16`): the `AbilityDef` id it fires. */
  readonly abilityDefId: AbilityDefId;
  /** The summon's target filter (`R-5.16`); always `enemy`. */
  readonly targetFilter: SummonTargetFilter;
  /** `R-5.16` — the `LAYER_ENEMY`, player-owned faction the entity carries. */
  readonly faction: SummonFaction;
  /** `R-5.16` — ticks remaining before the summon despawns; `0` means expired. */
  lifetimeRemainingTicks: number;
}

/** What {@link SummonRegistry.spawn} takes to create a summon row (`R-5.16`). */
export interface SummonSpec {
  readonly ownerHandle: EntityHandle;
  readonly summonHandle: EntityHandle;
  readonly abilityDefId: AbilityDefId;
  readonly targetFilter: SummonTargetFilter;
  readonly lifetimeTicks: number;
}

/**
 * The run's live summons (`R-5.16`). A handle-keyed `Map` plus an explicit
 * spawn-order array; the array's insertion order defines "oldest", so no `Map`
 * iteration is ever consulted for an order-sensitive result.
 */
export class SummonRegistry {
  private readonly byHandle = new Map<EntityHandle, SummonState>();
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
    if (evicted !== null) this.release(evicted);

    this.byHandle.set(spec.summonHandle, {
      ownerHandle: spec.ownerHandle,
      abilityDefId: spec.abilityDefId,
      targetFilter: spec.targetFilter,
      faction: SUMMON_FACTION,
      lifetimeRemainingTicks: spec.lifetimeTicks,
    });
    this.spawnOrder.push(spec.summonHandle);
    return evicted;
  }

  /** The live summon row for `handle`, or `undefined`. */
  get(handle: EntityHandle): SummonState | undefined {
    return this.byHandle.get(handle);
  }

  /** Whether `handle` is a live summon. */
  has(handle: EntityHandle): boolean {
    return this.byHandle.has(handle);
  }

  /**
   * `R-5.16` — drop `handle`'s row. Called when a summon despawns for any
   * reason (lifetime expiry, death, or cap eviction), so no per-entity state
   * outlives the entity. Idempotent.
   */
  release(handle: EntityHandle): void {
    this.byHandle.delete(handle);
    const index = this.spawnOrder.indexOf(handle);
    if (index !== -1) this.spawnOrder.splice(index, 1);
  }

  /** The number of live summons (`R-5.16`'s cap is checked against this). */
  liveCount(): number {
    return this.byHandle.size;
  }

  /**
   * `R-5.16` — advance every live summon's lifetime by one tick and return the
   * handles whose lifetime just reached zero, **in spawn order** (oldest first).
   * The returned handles are released by the caller once their entities are
   * destroyed, so the registry never holds an expired summon.
   */
  tickLifetimes(): EntityHandle[] {
    const expired: EntityHandle[] = [];
    for (let i = 0; i < this.spawnOrder.length; i += 1) {
      const handle = this.spawnOrder[i]!;
      const state = this.byHandle.get(handle);
      if (state === undefined) continue;
      if (state.lifetimeRemainingTicks > 0) state.lifetimeRemainingTicks -= 1;
      if (state.lifetimeRemainingTicks === 0) expired.push(handle);
    }
    return expired;
  }

  /** The oldest live summon, or `null`. Scans the spawn-order array. */
  private oldestLive(): EntityHandle | null {
    for (let i = 0; i < this.spawnOrder.length; i += 1) {
      const handle = this.spawnOrder[i]!;
      if (this.byHandle.has(handle)) return handle;
    }
    return null;
  }

  /**
   * Drop every row — run start and run reset. The spawn-order array is emptied
   * too, so no handle from a previous run survives (`R-5.16`).
   */
  clear(): void {
    this.byHandle.clear();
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
 * (the one release point), and the summon's handle-keyed row is dropped here.
 *
 * No second free path is added: the entity is freed by `CleanupSystem`'s drain
 * exactly as any other entity, and the handle-keyed state needs no release hook
 * (`EntityTable.free`'s generation bump already makes it unreachable).
 *
 * Returns the handles queued for destruction, in spawn order (oldest first).
 */
export function expireSummons(registry: SummonRegistry, sink: SummonDestroySink): EntityHandle[] {
  const expired = registry.tickLifetimes();
  for (let i = 0; i < expired.length; i += 1) {
    const handle = expired[i]!;
    registry.release(handle);
    sink.destroy(handle);
  }
  return expired;
}

/** Per-world summon registries. Absent means the world has no summons. */
const summonRegistryByWorld = new WeakMap<object, SummonRegistry>();

/**
 * The run's summon registry for `world`, created on first use (`R-5.16`). The
 * registry is handle-keyed, per-column run state; it is **not** a `world.stores`
 * member because the `Summon` SoA store of `02` §4.4 is not built yet (a later
 * task's, like the other unbuilt stores) — until then this handle-keyed registry
 * is the summon lifecycle and a `world`-keyed lookup is its home.
 */
export function summonRegistryFor(world: object): SummonRegistry {
  let registry = summonRegistryByWorld.get(world);
  if (registry === undefined) {
    registry = new SummonRegistry();
    summonRegistryByWorld.set(world, registry);
  }
  return registry;
}
