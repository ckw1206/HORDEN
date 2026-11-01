/**
 * `sim/ecs/lifecycle` — deferred destruction (10-modules.md §3.2, L2).
 *
 * `02` §4.3: removal cannot happen mid-iteration. A system calls
 * `queue.destroy(handle)`, which appends to the destroy queue; the drain runs
 * at the documented point (CleanupSystem, last in the tick, `02` §5.3) and is
 * the only place a slot is actually freed. That keeps a system iterating a
 * store in ascending-index order safe (R-2.11) and keeps cross-references by
 * handle valid for the whole tick.
 *
 * The queue is a plain array drained from the front (FIFO), so the apply order
 * is exactly the request order — no key-order dependence (R-16.4).
 *
 * This module holds identity and lifecycle only. It does **not** emit
 * `EntityDespawned` (that belongs to the tick's event sink, an M1 T3 seam) and
 * it does **not** own the `DYING` window (a combat rule, out of T2's scope).
 */

import type { EntityHandle } from "@/core/ecs";
import type { EntityTable } from "./entity";

/**
 * The named "free the slot and release nothing" release.
 *
 * The `sim/ecs` layer owns **no** per-entity stores, so freeing a slot without
 * releasing stores is the correct behaviour *here* — this is the bare lifecycle
 * the `sim/ecs` unit tests exercise. Any caller that **does** own stores must
 * pass a real release (production passes `releaseEntity`), because a slot freed
 * without its stores released hands the dead entity's health/statuses to the
 * next occupant (T34/T38's defect).
 *
 * **T40.** Since `EntityTable.free` now runs the release it was constructed with
 * ({@link EntityTable}), this constant and the production `releaseEntity` are the
 * same code on different tables: on a bare table it releases nothing, on the
 * world's table it releases the stores. It remains exported so the `drain`
 * signature is explicit and the `sim/ecs` tests name the bare release.
 *
 * `drain`'s `release` parameter is **required** precisely so that choosing this
 * is a deliberate, memorable act a reviewer can see — not a forgotten argument
 * that silently compiles. See {@link DestroyQueue.drain}.
 */
export const RELEASE_NOTHING: (handle: EntityHandle, table: EntityTable) => boolean = (
  handle,
  table,
) => table.free(handle);

/** The two-phase destroy queue (`02` §4.3). */
export class DestroyQueue {
  private queue: EntityHandle[] = [];

  /** Append a handle to the destroy queue; the slot is untouched until drain. */
  destroy(handle: EntityHandle): void {
    this.queue.push(handle);
  }

  /**
   * Drain the queue in FIFO order, freeing each still-live slot in the table
   * (`02` §4.3). Returns the handles actually despawned, in request order. A
   * handle already dead is skipped, so a slot is never freed twice.
   *
   * **`release` — required, the single release point.** `release(handle)` owns
   * freeing the slot; it must release the handle's per-entity stores *and* free
   * the slot, and return whether the slot was freed. `CleanupSystem` passes its
   * one shared `releaseEntity`, so the destroy-queue path and the
   * `finalizeDying` path cannot drift apart when a new per-entity store is added
   * (T38: the previous fix released on only one of the two paths).
   *
   * The parameter is **required**, not optional: with it optional, `drain(table)`
   * compiled and freed the table directly, releasing nothing — a caller could
   * leak a slot's stores and no test would fail (T39). A caller that genuinely
   * wants the bare free must say so with {@link RELEASE_NOTHING}; every other
   * caller says what happens to the entity's per-entity state.
   */
  drain(
    table: EntityTable,
    release: (handle: EntityHandle, table: EntityTable) => boolean,
  ): EntityHandle[] {
    const despawned: EntityHandle[] = [];
    for (const handle of this.queue) {
      if (release(handle, table)) despawned.push(handle);
    }
    this.queue.length = 0;
    return despawned;
  }

  /** Number of handles awaiting drain. */
  get pendingCount(): number {
    return this.queue.length;
  }
}
