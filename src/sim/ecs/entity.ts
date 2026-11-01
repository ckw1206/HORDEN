/**
 * `sim/ecs/entity` — the per-world entity table (10-modules.md §3.2, L2).
 *
 * Owns allocation, the free-list and the generation check (`02` §4.1/§4.2,
 * charter §2.2, R-16.7). The packed handle primitives themselves are L0
 * (`core/ecs`) and are consumed, not redeclared.
 *
 * Index 0 is reserved: it is `NULL_HANDLE` (`core/ids`) and is never a live
 * slot, so no caller can mistake "no entity" for a real one.
 *
 * Determinism (`02` §4.2): allocation is per-world monotonic and recycled
 * through a free-list, so the index a gameplay entity receives depends only on
 * the deterministic spawn/destroy sequence (R-16.4) — never on Map/object key
 * order. The free-list itself is a plain array, which is insertion-ordered by
 * construction (R-16.2/R-16.4).
 */

import { allocHandle, gen, idx, NULL_HANDLE, type EntityHandle } from "@/core/ecs";

/** The reserved index of `NULL_HANDLE`; slot 0 is never allocated. */
const RESERVED_NULL_INDEX = idx(NULL_HANDLE);

/**
 * Release `handle` from every per-entity (entity-index-keyed) store the table's
 * owner holds. Injected at construction (see {@link EntityTable}'s
 * `releaseStores`) so that freeing a slot and releasing the state that must not
 * outlive it are **one indivisible act**: `free` always runs it.
 *
 * A bare `sim/ecs` table (its own unit tests, and no stores) binds
 * {@link RELEASE_NO_STORES}; the world's table binds the store release built
 * from `PER_ENTITY_STORES` (`sim/systems/cleanup-system`).
 */
export type StoreRelease = (handle: EntityHandle) => void;

/**
 * The `StoreRelease` for a table that owns **no** per-entity stores — the bare
 * `sim/ecs` lifecycle. It releases nothing because there is nothing to release;
 * naming it is deliberate, and it is the analogue of T39's `RELEASE_NOTHING`.
 */
export const RELEASE_NO_STORES: StoreRelease = () => {};

/**
 * A per-world entity table. Slots grow monotonically; freed slots are pushed
 * onto a LIFO free-list and reused before a new index is carved (`02` §4.2
 * "pop head").
 *
 * **Freeing releases, by construction (T40).** The constructor takes the
 * caller's `releaseStores`, and {@link free} runs it before the slot is
 * recycled. There is therefore **no way to free a slot without releasing its
 * per-entity stores** — the unguarded `free` that leaked silently is not
 * expressible. Before T40, `EntityTable.free` was a public standalone free and
 * `sim.world.handles.free(handle)` released nothing (T34/T38/T39's leak).
 */
export class EntityTable {
  /** Generation per slot index; `generations[0]` stays 0 (reserved). */
  private generations: number[] = [0];
  /** Liveness per slot index; `alive[0]` stays false (reserved). */
  private alive: boolean[] = [false];
  /** Indices of free slots, LIFO (02 §4.2). */
  private freeList: number[] = [];
  /** The next never-yet-allocated index. */
  private nextIndex = 1;
  /** Releases a handle's per-entity stores; run by {@link free}. */
  private readonly releaseStores: StoreRelease;

  /**
   * @param releaseStores releases a handle's per-entity stores when its slot
   *   frees. Required: a table with stores must say how to release them, and a
   *   bare table must say so explicitly with {@link RELEASE_NO_STORES}.
   */
  constructor(releaseStores: StoreRelease) {
    this.releaseStores = releaseStores;
  }

  /** Allocate a fresh handle: pop the free-list, else carve a new index. */
  alloc(): EntityHandle {
    const freeSlot = this.freeList.pop();
    const index = freeSlot === undefined ? this.nextIndex++ : freeSlot;
    this.alive[index] = true;
    // A never-used slot starts at generation 0; a reused slot keeps the bumped
    // generation written by `free`, so the packed handle carries the post-free
    // generation and a stale handle of the previous generation can never match
    // this slot again (R-16.7).
    const generation = this.generations[index] ?? 0;
    this.generations[index] = generation;
    return allocHandle(index, generation);
  }

  /**
   * Release a live slot: **release the handle's per-entity stores** (the
   * injected {@link releaseStores}), then mark it dead, bump its generation so
   * stale handles are rejected, and push it onto the free-list (`02` §4.2,
   * `R-7.7`). Returns whether the handle addressed a live slot; a stale handle
   * is a no-op and releases nothing.
   *
   * Releasing is fused into freeing (T40): a caller cannot free a slot and
   * forget the stores, because there is no free that skips the release.
   */
  free(handle: EntityHandle): boolean {
    if (!this.isAlive(handle)) return false;
    // `R-7.7`: the dead entity's per-entity state must not survive into the
    // next occupant of this slot. This runs before the generation bump so the
    // store's own index-keyed removal still sees a live handle.
    this.releaseStores(handle);
    const index = idx(handle);
    this.alive[index] = false;
    this.generations[index] = gen(handle) + 1;
    this.freeList.push(index);
    return true;
  }

  /**
   * Generation-checked liveness (R-16.7). A handle is live only if its slot is
   * allocated *and* the slot's current generation matches the handle's — so a
   * stale handle can never resurrect a recycled slot. `NULL_HANDLE` is dead.
   */
  isAlive(handle: EntityHandle): boolean {
    const index = idx(handle);
    if (index === RESERVED_NULL_INDEX) return false;
    return this.alive[index] === true && (this.generations[index] ?? 0) === gen(handle);
  }

  /**
   * The packed handle for a slot index at the generation it currently holds, or
   * `NULL_HANDLE` for the reserved index 0 (`R-16.7`). Non-allocating: unlike
   * {@link liveHandles}, which builds an array, this is safe on the per-frame
   * snapshot path (`AGENTS.md` §4).
   *
   * A dead-but-not-freed slot with a bumped generation is not live, so this
   * returns `NULL_HANDLE`; the snapshot only asks for rows a live store exposes,
   * so that case is not reachable from a published block.
   */
  handleAt(index: number): EntityHandle {
    if (index === RESERVED_NULL_INDEX) return NULL_HANDLE;
    if (this.alive[index] !== true) return NULL_HANDLE;
    return allocHandle(index, this.generations[index] ?? 0);
  }

  /** The handles currently live, in ascending index order (R-2.11/R-16.4). */
  liveHandles(): EntityHandle[] {
    const handles: EntityHandle[] = [];
    for (let index = 1; index < this.alive.length; index++) {
      if (this.alive[index] === true) {
        handles.push(allocHandle(index, this.generations[index] ?? 0));
      }
    }
    return handles;
  }

  /** Count of live slots. */
  get liveCount(): number {
    let count = 0;
    for (let index = 1; index < this.alive.length; index++) {
      if (this.alive[index] === true) count++;
    }
    return count;
  }

  /** Current free-list depth (used to assert cycles do not grow it). */
  get freeListLength(): number {
    return this.freeList.length;
  }

  /** Number of slot indices carved so far, including the reserved index 0. */
  get slotCapacity(): number {
    return this.generations.length;
  }
}
