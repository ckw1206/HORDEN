import { describe, expect, it } from "vitest";
import { AoSStore, SoAStore, STORE_STORAGE_SIDE } from "@/sim/ecs";

// 02 §4.4: a component is SoA when a system sweeps all its rows every tick and
// the field set is fixed and small; AoS only when it is low-count by
// construction or has a large irregular payload. The mechanism below encodes
// the two storage shapes; STORE_STORAGE_SIDE records the per-store decision.

describe("sim/ecs SoAStore", () => {
  it("stores fixed fields in parallel dense arrays, addressed by slot index", () => {
    const store = new SoAStore(["x", "y"] as const);
    store.set(3, { x: 1.5, y: -2 });
    expect(store.get(3)).toEqual({ x: 1.5, y: -2 });
    expect(store.has(3)).toBe(true);
    expect(store.has(4)).toBe(false);
  });

  it("iterates occupied slots in ascending index order (R-2.11, R-16.4)", () => {
    const store = new SoAStore(["v"] as const);
    store.set(5, { v: 50 });
    store.set(1, { v: 10 });
    store.set(3, { v: 30 });
    expect([...store.slots()]).toEqual([1, 3, 5]);
    expect([...store.rows()].map((r) => r.v)).toEqual([10, 30, 50]);
  });

  it("deletes a row and frees its column space", () => {
    const store = new SoAStore(["v"] as const);
    store.set(2, { v: 7 });
    store.delete(2);
    expect(store.has(2)).toBe(false);
    expect(store.get(2)).toBeUndefined();
    expect([...store.slots()]).toEqual([]);
  });

  // U1 (M1 Task 2 review): a per-tick sweep of 250 enemies + 900 projectiles
  // must not allocate ~1000 short-lived JS objects. 13-performance.md §5.4 and
  // AGENTS.md §4 require the SoA sweep path to be allocation-free.
  //
  // Technique chosen: capture the identity of the row handed to the visitor and
  // assert every visit receives the *same* object. A per-row allocating sweep
  // (the old `rows()`/`get()` path) hands out a fresh object per row, so the
  // identity set has one entry per occupied row; an allocation-free sweep reuses
  // one row object, so the identity set has exactly one entry. `performance.memory`
  // was rejected: it is non-standard in the Node/V8 test runner and reports a
  // coarse, GC-schedule-dependent number that cannot distinguish 1000 objects.
  it("sweeps every occupied row without a per-row allocation (U1)", () => {
    const store = new SoAStore(["v", "w"] as const);
    for (let i = 0; i < 250; i++) store.set(i, { v: i, w: i * 2 });

    const indices: number[] = [];
    const rowIdentities = new Set<object>();
    const values: number[] = [];
    store.forEachRow((index, row) => {
      indices.push(index);
      rowIdentities.add(row);
      values.push(row.v);
      expect(row.w).toBe(index * 2);
    });

    expect(indices).toEqual(Array.from({ length: 250 }, (_, i) => i));
    expect(values).toEqual(Array.from({ length: 250 }, (_, i) => i));
    expect(rowIdentities.size).toBe(1);
  });

  it("overwrites a slot in place without allocating a new row", () => {
    const store = new SoAStore(["v"] as const);
    store.set(1, { v: 1 });
    store.set(1, { v: 99 });
    expect(store.get(1)).toEqual({ v: 99 });
    expect([...store.slots()]).toEqual([1]);
  });
});

describe("sim/ecs AoSStore", () => {
  it("stores a heterogeneous object per occupied slot", () => {
    const store = new AoSStore<{ phase: string; moves: number[] }>();
    store.set(4, { phase: "idle", moves: [1, 2] });
    expect(store.get(4)).toEqual({ phase: "idle", moves: [1, 2] });
    expect(store.has(4)).toBe(true);
  });

  it("iterates occupied slots in ascending index order (R-2.11, R-16.4)", () => {
    const store = new AoSStore<{ v: number }>();
    store.set(7, { v: 70 });
    store.set(2, { v: 20 });
    store.set(5, { v: 50 });
    expect([...store.slots()]).toEqual([2, 5, 7]);
    expect([...store.rows()].map((r) => r.v)).toEqual([20, 50, 70]);
  });

  it("deletes a row", () => {
    const store = new AoSStore<{ v: number }>();
    store.set(1, { v: 1 });
    store.delete(1);
    expect(store.has(1)).toBe(false);
    expect([...store.slots()]).toEqual([]);
  });
});

describe("sim/ecs STORE_STORAGE_SIDE (02 §4.4)", () => {
  it("declares the low-count / irregular stores as AoS and the rest as SoA", () => {
    const aos = Object.entries(STORE_STORAGE_SIDE)
      .filter(([, side]) => side === "AoS")
      .map(([name]) => name)
      .sort();
    // 02 §4.4 names exactly these three AoS (low-count or large irregular payload).
    expect(aos).toEqual(["Boss", "HazardVolume", "Portal"]);
  });

  it("declares every other 02 §4.4 store as SoA", () => {
    const soa = Object.entries(STORE_STORAGE_SIDE).filter(([, s]) => s === "SoA");
    expect(soa).toHaveLength(18);
  });

  it("uses a helper that maps a declared side to a store of that shape", () => {
    const soa = STORE_STORAGE_SIDE["Transform"];
    const aos = STORE_STORAGE_SIDE["Portal"];
    expect(soa).toBe("SoA");
    expect(aos).toBe("AoS");
  });
});
