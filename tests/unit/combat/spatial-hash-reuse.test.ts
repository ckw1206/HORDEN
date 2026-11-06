/**
 * `sim/spatial/spatial-hash` bucket and entry reuse. `AGENTS.md` §4: code reached
 * from the fixed-step update does not allocate, and the grid is rebuilt every tick
 * (`R-2.10`). After a warm-up rebuild, rebuilding over the same cells must
 * create no bucket arrays, add no map entries, grow neither the entry pool nor the
 * occupied-cell list, and hand out the same entry objects; a rebuild must never
 * change what a query returns (`R-2.11`).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { allocHandle, idx, type EntityHandle } from "@/core/ecs";
import { SpatialHashGrid, cellIndex, createCandidateBuffer } from "@/sim/spatial";
import type { SpatialEntry } from "@/sim/spatial";

const h = (index: number): EntityHandle => allocHandle(index, 0);

/** The grid's private cell map, read for identity checks only. */
function cellsOf(grid: SpatialHashGrid): Map<number, unknown[]> {
  return (grid as unknown as { cells: Map<number, unknown[]> }).cells;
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
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("a rebuild over the same cells keeps every bucket array: identity is preserved across clear()", () => {
    const grid = new SpatialHashGrid();
    rebuild(grid, POINTS);
    const before = new Map(cellsOf(grid)); // key -> bucket array identity
    expect(before.size).toBeGreaterThan(0);

    rebuild(grid, POINTS);
    const after = cellsOf(grid);
    expect(after.size).toBe(before.size);
    for (const [key, bucket] of before) expect(after.get(key)).toBe(bucket);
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

  it("a steady-state rebuild performs no map insertions (a fresh bucket per occupied cell would)", () => {
    const grid = new SpatialHashGrid();
    rebuild(grid, POINTS); // warm-up: the buckets are created here
    const cells = cellsOf(grid);
    const realSet = Map.prototype.set;
    let setsOnCells = 0;
    vi.spyOn(Map.prototype, "set").mockImplementation(function (
      this: Map<unknown, unknown>,
      key: unknown,
      value: unknown,
    ) {
      if (this === cells) setsOnCells += 1;
      return realSet.call(this, key, value);
    });

    for (let tick = 0; tick < 5; tick += 1) rebuild(grid, POINTS);
    expect(setsOnCells).toBe(0);
  });

  it("a cell that empties and refills reuses its own bucket, and a stale entry never leaks into a query", () => {
    const grid = new SpatialHashGrid();
    rebuild(grid, [[0, 0]]);
    const key = [...cellsOf(grid).keys()][0]!;
    const bucket = cellsOf(grid).get(key)!;

    rebuild(grid, [[50, 50]]); // the first cell is now empty
    expect(query(grid, 0, 0, 2)).toEqual([]);
    expect(query(grid, 50, 50, 2)).toEqual([1]);

    rebuild(grid, [[0, 0]]); // refilled
    expect(cellsOf(grid).get(key)).toBe(bucket);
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
