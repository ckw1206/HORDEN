import { describe, expect, it } from "vitest";
import { publishRenderSnapshot } from "@/sim/snapshot";
import { createPerfCounterChannel } from "@/core/perf";
import { allocHandle, NULL_HANDLE } from "@/core/ecs";
import type { RenderSnapshot } from "@/core/contracts";
import { createDamageInstance, DamageQueue } from "@/sim/combat";

/**
 * `02` §9.1 fixes the `RenderSnapshot` contract; `publishRenderSnapshot(sim,
 * alpha)` is the producer `02` §3.1's loop calls after a tick batch. These tests
 * hold the producer to the contract's shape and the two properties a consumer
 * depends on: **ascending packed-handle order** (`R-2.11`) and a **render-only
 * `alpha`** carried through unchanged (R-2.12).
 *
 * The producer reads the same SoA stores the systems write, reached through
 * `world.stores.byName` exactly as `collision-system` does; a test supplies stub
 * stores so it declares exactly the rows it needs (`02` §10.2).
 */

/** A minimal Transform store: rows keyed by slot index. */
function transformStore(rows: Map<number, { x: number; y: number; z: number; rotY: number }>) {
  return {
    forEachRow(fn: (index: number, row: Record<string, number>) => void): void {
      for (const index of [...rows.keys()].sort((a, b) => a - b)) {
        const r = rows.get(index)!;
        fn(index, { x: r.x, y: r.y, z: r.z, rotY: r.rotY });
      }
    },
    get(index: number): Record<string, number> | undefined {
      const r = rows.get(index);
      return r === undefined ? undefined : { x: r.x, y: r.y, z: r.z, rotY: r.rotY };
    },
  };
}

/** A minimal RenderReference store (`02` §4.4: `meshKindId`, `tint`). */
function renderRefStore(rows: Map<number, { meshKind: number; tint: number }>) {
  return {
    get(index: number): Record<string, number> | undefined {
      const r = rows.get(index);
      return r === undefined ? undefined : { meshKind: r.meshKind, tint: r.tint };
    },
  };
}

/** Build a `sim` shim carrying exactly the fields the producer reads. */
function simWith(stores: Map<string, unknown>, tick: number) {
  const handles = {
    liveHandles: () => [] as number[],
    isAlive: () => true,
  };
  // The write side (`sink`) goes on the sim; the read side (`store`) is held here,
  // exactly as production splits them (`createPerfCounterChannel`). `Sim.perf` is
  // a bare sink, so a test reads counters from the store it owns.
  const perf = createPerfCounterChannel();
  return {
    world: { tick, stores: { byName: stores }, handles, queues: { damage: new DamageQueue(2) } },
    perf: perf.sink,
    store: perf.store,
  };
}

describe("sim/snapshot publishRenderSnapshot — 02 §9.1", () => {
  it("packs one 7-float row per positioned entity, ascending slot index (R-2.11)", () => {
    const stores = new Map<string, unknown>();
    stores.set(
      "Transform",
      transformStore(
        new Map([
          [3, { x: 1, y: 0, z: 2, rotY: 0.5 }],
          [1, { x: -1, y: 0, z: 0, rotY: 0 }],
        ]),
      ),
    );
    stores.set("RenderReference", renderRefStore(new Map([[1, { meshKind: 2, tint: 7 }]])));
    const snapshot = publishRenderSnapshot(simWith(stores, 12) as never, 0.25);

    // Two rows, ascending slot index 1 then 3 — even though the store was seeded
    // 3 first, so a Map-key-order read would fail this.
    expect(snapshot.entities.length).toBe(2 * 7);
    const firstIndex = snapshot.entities[0]! & 0xffff;
    const secondIndex = snapshot.entities[7]! & 0xffff;
    expect(firstIndex).toBe(1);
    expect(secondIndex).toBe(3);
    // The declared lanes: [handle, x, y, z, rotY, meshKind, tint].
    expect(snapshot.entities[1]).toBeCloseTo(-1);
    expect(snapshot.entities[2]).toBeCloseTo(0);
    expect(snapshot.entities[3]).toBeCloseTo(0);
    expect(snapshot.entities[5]).toBe(2); // meshKind
    expect(snapshot.entities[6]).toBe(7); // tint
  });

  it("carries the completed tick and the render-only alpha through unchanged (R-2.12)", () => {
    const snapshot = publishRenderSnapshot(simWith(new Map(), 42) as never, 0.75);
    expect(snapshot.tick).toBe(42);
    expect(snapshot.alpha).toBeCloseTo(0.75);
  });

  it("publishes an empty block and a null lock when the world carries no positioned entities", () => {
    const snapshot = publishRenderSnapshot(simWith(new Map(), 0) as never, 0);
    expect(snapshot.entities.length).toBe(0);
    expect(snapshot.lockOnHandle).toBeNull();
    expect(snapshot.bosses).toEqual([]);
  });

  it("publishes the lock target packed, and never as a raw index (R-16.7)", () => {
    const stores = new Map<string, unknown>();
    const handle = allocHandle(5, 2);
    stores.set("Target", { get: () => ({ targetHandle: handle }) });
    const snapshot = publishRenderSnapshot(simWith(stores, 3) as never, 0);
    expect(snapshot.lockOnHandle).toBe(handle);
    expect(snapshot.lockOnHandle).not.toBe(NULL_HANDLE);
  });

  it("does not mutate the counters bag when publishing", () => {
    const sim = simWith(new Map(), 1);
    const snapshot: RenderSnapshot = publishRenderSnapshot(sim as never, 0);
    // Publishing refresh the counters from (empty) stores; it must not touch the
    // published snapshot's tick or invent an entity count.
    expect(sim.store.snapshot().activeEntities).toBe(0);
    expect(snapshot.tick).toBe(1);
  });

  // 13 §11.1/§11.4: the sim writes the counters; the publish path is the sim's
  // write side. Deleting `refreshPerfCounters` leaves `activeEntities` at 0 and
  // this fails — the counter would be reported but never produced.
  it("refreshes the write-only PerfCounters from live store state (13 §11.4)", () => {
    const stores = new Map<string, unknown>();
    stores.set("Health", { size: 7 });
    stores.set("Projectile", { liveCount: 3, droppedSpawnCount: 2 });
    const sim = simWith(stores, 5);
    publishRenderSnapshot(sim as never, 0);
    const counters = sim.store.snapshot();
    expect(counters.activeEntities).toBe(7);
    expect(counters.activeProjectiles).toBe(3);
    expect(counters.projectileDroppedSpawns).toBe(2);
    expect(counters.poolGrowthEvents).toBe(0);
  });

  // 13 §5.3 gate A10: the damage queue's doubling count is the one producer of
  // `poolGrowthEvents`. Deleting the producer line leaves it at 0 and this fails.
  it("reports the damage queue's growth events as poolGrowthEvents (13 §5.3, A10)", () => {
    const sim = simWith(new Map<string, unknown>(), 1);
    for (let i = 0; i < 3; i += 1) sim.world.queues.damage.enqueue(createDamageInstance());
    publishRenderSnapshot(sim as never, 0);
    expect(sim.store.snapshot().poolGrowthEvents).toBe(1);
  });
});
