import { describe, expect, it } from "vitest";
import { EntityTable, RELEASE_NO_STORES } from "@/sim/ecs";
import { DestroyQueue, RELEASE_NOTHING } from "@/sim/ecs";

// 02 §4.3: despawn is two-phase. `destroy(handle)` queues; `drain(...)` applies
// (frees the slot, bumping the generation) at the documented point —
// CleanupSystem, last in the tick — never mid-tick.
//
// The `release` argument is required (T39): these tests exercise the bare
// lifecycle, and `sim/ecs` owns no stores, so they pass `RELEASE_NOTHING` — the
// named "free the slot, release nothing" release — rather than a missing
// argument. Production passes `releaseEntity`.
describe("sim/ecs DestroyQueue", () => {
  it("queues a handle without freeing its slot mid-tick", () => {
    const table = new EntityTable(RELEASE_NO_STORES);
    const queue = new DestroyQueue();
    const h = table.alloc();
    queue.destroy(h);
    // Still alive: the queue has not been drained.
    expect(table.isAlive(h)).toBe(true);
    expect(queue.pendingCount).toBe(1);
  });

  it("frees slots only when drained — the documented point", () => {
    const table = new EntityTable(RELEASE_NO_STORES);
    const queue = new DestroyQueue();
    const h = table.alloc();
    queue.destroy(h);
    const despawned = queue.drain(table, RELEASE_NOTHING);
    expect(despawned).toEqual([h]);
    expect(table.isAlive(h)).toBe(false);
    expect(queue.pendingCount).toBe(0);
  });

  it("drains in FIFO queue order so the apply order is the request order", () => {
    const table = new EntityTable(RELEASE_NO_STORES);
    const queue = new DestroyQueue();
    const a = table.alloc();
    const b = table.alloc();
    const c = table.alloc();
    queue.destroy(a);
    queue.destroy(b);
    queue.destroy(c);
    expect(queue.drain(table, RELEASE_NOTHING)).toEqual([a, b, c]);
  });

  it("ignores a stale queued handle rather than double-freeing the slot", () => {
    const table = new EntityTable(RELEASE_NO_STORES);
    const queue = new DestroyQueue();
    const stale = table.alloc();
    // Queue the SAME handle twice in one drain: the second free must be a no-op,
    // or the slot lands on the free-list twice and the free list grows.
    queue.destroy(stale);
    queue.destroy(stale);
    expect(queue.drain(table, RELEASE_NOTHING)).toEqual([stale]);
    expect(table.freeListLength).toBe(1);
    // A later drain of the same (now dead) handle is likewise a no-op.
    queue.destroy(stale);
    expect(queue.drain(table, RELEASE_NOTHING)).toEqual([]);
    expect(table.freeListLength).toBe(1);
  });

  it("does not grow the free list across repeated destroy/alloc cycles", () => {
    const table = new EntityTable(RELEASE_NO_STORES);
    const queue = new DestroyQueue();
    for (let i = 0; i < 500; i++) {
      const h = table.alloc();
      queue.destroy(h);
      queue.drain(table, RELEASE_NOTHING);
    }
    expect(table.freeListLength).toBe(1);
    expect(table.liveCount).toBe(0);
  });
});
