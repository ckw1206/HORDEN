/**
 * `sim/spatial/spatial-hash` bucket and entry reuse. `AGENTS.md` §4: code reached
 * from the fixed-step update does not allocate, and the grid is rebuilt every tick
 * (`R-2.10`). After a warm-up rebuild, rebuilding over the same cells must
 * create no bucket arrays, add no map entries, grow neither the entry pool nor the
 * occupied-cell list, and hand out the same entry objects; a rebuild must never
 * change what a query returns (`R-2.11`).
 */
import { describe, expect, it } from "vitest";
import { allocHandle, idx, type EntityHandle } from "@/core/ecs";
import { GRID_CELL_COUNT, SpatialHashGrid, cellIndex, createCandidateBuffer } from "@/sim/spatial";
import type { SpatialEntry } from "@/sim/spatial";

const h = (index: number): EntityHandle => allocHandle(index, 0);

/** The grid's private bucket array, read for identity and size checks only. */
function cellsOf(grid: SpatialHashGrid): unknown[][] {
  return (grid as unknown as { cells: unknown[][] }).cells;
}

/** The grid's private entry pool and occupied-cell bookkeeping, read for bounds checks only. */
function poolOf(grid: SpatialHashGrid): SpatialEntry[] {
  return (grid as unknown as { pooled: SpatialEntry[] }).pooled;
}

function occupiedCountOf(grid: SpatialHashGrid): number {
  return (grid as unknown as { occupiedCount: number }).occupiedCount;
}

function rebuild(grid: SpatialHashGrid, points: ReadonlyArray<readonly [number, number]>): void {
  grid.clear();
  points.forEach(([x, z], i) => grid.insert(h(i + 1), x, z));
}

function query(grid: SpatialHashGrid, x: number, z: number, r: number): number[] {
  const out = grid.queryRadius(x, z, r, createCandidateBuffer());
  return out.entries.slice(0, out.length).map((e) => idx(e.handle));
}

const POINTS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [1, 1],
  [9, 0],
  [9.5, 1],
  [-20, 15],
  [30, -30],
];

describe("SpatialHashGrid bucket reuse (AGENTS.md §4, R-2.10)", () => {
  it("a rebuild keeps every bucket array: identity is preserved across clear()", () => {
    const grid = new SpatialHashGrid();
    const before = [...cellsOf(grid)];
    expect(before).toHaveLength(GRID_CELL_COUNT);

    rebuild(grid, POINTS);
    rebuild(grid, POINTS);
    const after = cellsOf(grid);
    expect(after).toHaveLength(GRID_CELL_COUNT);
    for (let i = 0; i < before.length; i += 1) expect(after[i]).toBe(before[i]);
  });

  it("repeated rebuilds keep the entry pool bounded, reuse the same entry objects, and keep the occupied count at the distinct cell count", () => {
    const grid = new SpatialHashGrid();
    const distinctCells = new Set(POINTS.map(([x, z]) => `${cellIndex(x)},${cellIndex(z)}`)).size;
    rebuild(grid, POINTS);
    const firstEntries = [...poolOf(grid)];
    expect(firstEntries).toHaveLength(POINTS.length);
    expect(occupiedCountOf(grid)).toBe(distinctCells);
    expect(distinctCells).toBeLessThan(POINTS.length); // some cells hold more than one entry

    // Bounded loop with assertions inside it: a regression fails on the first tick
    // instead of running away.
    for (let tick = 0; tick < 20; tick += 1) {
      rebuild(grid, POINTS);
      const pool = poolOf(grid);
      expect(pool.length).toBe(POINTS.length);
      expect(occupiedCountOf(grid)).toBe(distinctCells);
      for (let i = 0; i < POINTS.length; i += 1) expect(pool[i]).toBe(firstEntries[i]);
    }
  });

  it("a smaller rebuild after a larger one neither shrinks nor grows the pool, and the occupied count follows the live cells", () => {
    const grid = new SpatialHashGrid();
    rebuild(grid, POINTS);
    rebuild(grid, [[0, 0]]);
    expect(poolOf(grid)).toHaveLength(POINTS.length);
    expect(occupiedCountOf(grid)).toBe(1);
    rebuild(grid, POINTS);
    expect(poolOf(grid)).toHaveLength(POINTS.length);
  });

  it("R-2.3: the stored cell count is fixed — entries far outside the arena add no bucket, and queries stay exact", () => {
    const grid = new SpatialHashGrid();
    const buckets = [...cellsOf(grid)];
    // 400 entries on a deterministic spiral reaching ~1e6 m out in every direction.
    const far: Array<readonly [number, number]> = [];
    for (let i = 0; i < 400; i += 1) {
      const r = i * 2500;
      far.push([(i % 2 === 0 ? 1 : -1) * r, (i % 3 === 0 ? 1 : -1) * (r / 2)]);
    }
    const inside: ReadonlyArray<readonly [number, number]> = [
      [0, 0],
      [3, 3],
      [69.9, 69.9],
    ];
    for (let tick = 0; tick < 3; tick += 1) rebuild(grid, [...inside, ...far]);

    expect(cellsOf(grid)).toHaveLength(GRID_CELL_COUNT);
    for (let i = 0; i < buckets.length; i += 1) expect(cellsOf(grid)[i]).toBe(buckets[i]);

    // Exact against brute force at in-arena and out-of-arena query sites.
    const all = [...inside, ...far];
    for (const [qx, qz, r] of [
      [0, 0, 5],
      [69.9, 69.9, 2],
      [70, 70, 200],
      [far[10]![0], far[10]![1], 3],
      [-1e7, 1e7, 4],
    ] as const) {
      const expected: number[] = [];
      all.forEach(([x, z], i) => {
        if ((x - qx) ** 2 + (z - qz) ** 2 <= r * r) expected.push(i + 1);
      });
      expect(query(grid, qx, qz, r)).toEqual(expected);
    }
  });

  it("a non-finite position or query neither adds a bucket nor appears in another query's results", () => {
    const grid = new SpatialHashGrid();
    grid.clear();
    grid.insert(h(1), Number.NaN, 0);
    grid.insert(h(2), 0, 0);
    expect(cellsOf(grid)).toHaveLength(GRID_CELL_COUNT);
    expect(query(grid, 0, 0, 5)).toEqual([2]);
    expect(query(grid, Number.NaN, 0, 5)).toEqual([]);
    expect(query(grid, 0, 0, Number.POSITIVE_INFINITY)).toEqual([2]);
  });

  it("a cell that empties and refills reuses its own bucket, and a stale entry never leaks into a query", () => {
    const grid = new SpatialHashGrid();
    rebuild(grid, [[0, 0]]);
    const slot = cellsOf(grid).findIndex((b) => b.length > 0);
    const bucket = cellsOf(grid)[slot]!;

    rebuild(grid, [[50, 50]]); // the first cell is now empty
    expect(query(grid, 0, 0, 2)).toEqual([]);
    expect(query(grid, 50, 50, 2)).toEqual([1]);

    rebuild(grid, [[0, 0]]); // refilled
    expect(cellsOf(grid)[slot]).toBe(bucket);
    expect(query(grid, 0, 0, 2)).toEqual([1]);
    expect(query(grid, 50, 50, 2)).toEqual([]);
  });

  it("R-2.11: query results after repeated rebuilds equal a freshly built grid, in ascending entity index", () => {
    const reused = new SpatialHashGrid();
    rebuild(reused, [[100, 100]]);
    // The control cell really is occupied by the warm-up rebuild: a query finds its entry.
    expect(query(reused, 100, 100, 3)).toEqual([1]);
    rebuild(reused, POINTS);
    rebuild(reused, [...POINTS].reverse()); // different insertion order, same set of cells
    rebuild(reused, POINTS);

    const fresh = new SpatialHashGrid();
    rebuild(fresh, POINTS);

    for (const [x, z, r] of [
      [0, 0, 5],
      [9, 0, 3],
      [-20, 15, 8],
      [0, 0, 60],
    ] as const) {
      const got = query(reused, x, z, r);
      expect(got).toEqual(query(fresh, x, z, r));
      expect(got).toEqual([...got].sort((a, b) => a - b));
    }
    expect(query(reused, 100, 100, 3)).toEqual([]); // the warm-up's lone entry is gone
  });
});
