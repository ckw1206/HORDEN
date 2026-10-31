/**
 * `sim/spatial/spatial-hash` tests (task 23). Every test name contains the `R-*`
 * it asserts. The grid is the `R-2.10` broad phase, so the tests hold it to both
 * directions of each property: a candidate inside the query cell set is
 * returned, and one outside it — even when it is inside the store — is not.
 */
import { describe, expect, it } from "vitest";
import { allocHandle, idx, type EntityHandle } from "@/core/ecs";
import {
  SPATIAL_HASH_CELL_M,
  SpatialHashGrid,
  cellIndex,
  createCandidateBuffer,
} from "@/sim/spatial";

const h = (index: number): EntityHandle => allocHandle(index, 0);

describe("SpatialHashGrid (R-2.10)", () => {
  it("R-2.10: the cell edge length is the rulebook's SPATIAL_HASH_CELL_M = 4.0", () => {
    expect(SPATIAL_HASH_CELL_M).toBe(4.0);
  });

  it("R-2.10: a radius query returns only entries whose XZ position is within the radius", () => {
    const grid = new SpatialHashGrid();
    grid.insert(h(1), 0, 0);
    grid.insert(h(2), 3, 0); // 3 m from origin
    grid.insert(h(3), 10, 0); // 10 m away

    const out = grid.queryRadius(0, 0, 4, createCandidateBuffer());
    const got = out.entries.slice(0, out.length).map((e) => idx(e.handle));
    expect(got).toEqual([1, 2]);
  });

  it("R-2.10: an entry outside the query cells but inside the store is NOT returned (a full-store scan would)", () => {
    // The discriminating case: 40 m away is in a different cell band entirely,
    // so a scan of the store would see it and the grid must not. This is what
    // proves the query path is the grid, not a full sweep.
    const grid = new SpatialHashGrid();
    grid.insert(h(1), 0, 0);
    grid.insert(h(2), 40, 40);

    const out = grid.queryRadius(0, 0, SPATIAL_HASH_CELL_M, createCandidateBuffer());
    const got = out.entries.slice(0, out.length).map((e) => idx(e.handle));
    expect(got).toEqual([1]);
    expect(got).not.toContain(2);
  });

  it("R-2.10: an entry in an overlapping cell but outside the radius is excluded by the distance test", () => {
    // (3, 3) floors into cell (0, 0), which the query rectangle for radius 1 at
    // the origin overlaps — so the cell walk alone would return it. Only the
    // squared-distance check removes it. This is the discriminating case for the
    // radius predicate (a cell-only test would pass without it).
    const grid = new SpatialHashGrid();
    grid.insert(h(1), 0, 0);
    grid.insert(h(2), 3, 3); // distance² = 18 > 1, same cell as the query origin

    const out = grid.queryRadius(0, 0, 1, createCandidateBuffer());
    const got = out.entries.slice(0, out.length).map((e) => idx(e.handle));
    expect(got).toEqual([1]);
  });

  it("R-2.11: query results are in ascending entity index regardless of insertion order", () => {
    const grid = new SpatialHashGrid();
    // Insert descending so a naive append would return them out of order.
    grid.insert(h(9), 1, 1);
    grid.insert(h(5), 1, 1);
    grid.insert(h(2), 1, 1);

    const out = grid.queryRadius(1, 1, 2, createCandidateBuffer());
    const got = out.entries.slice(0, out.length).map((e) => idx(e.handle));
    expect(got).toEqual([2, 5, 9]);
  });

  it("R-2.11: a query spanning several cells deduplicates an entry appearing in only one cell", () => {
    // One insert = one cell, so spanning many cells must still yield each entity
    // once: an entity on a cell boundary is exactly where a naive per-cell
    // gather would double-count it.
    const grid = new SpatialHashGrid();
    grid.insert(h(7), SPATIAL_HASH_CELL_M, SPATIAL_HASH_CELL_M);

    const out = grid.queryRadius(0, 0, 12, createCandidateBuffer());
    const got = out.entries.slice(0, out.length).map((e) => idx(e.handle));
    expect(got).toEqual([7]);
  });

  it("R-2.10: clear() empties the grid so a rebuild sees only this tick's inserts", () => {
    const grid = new SpatialHashGrid();
    grid.insert(h(1), 0, 0);
    grid.clear();
    const out = grid.queryRadius(0, 0, 4, createCandidateBuffer());
    expect(out.length).toBe(0);
  });

  it("R-16.6: cellIndex floors a coordinate to its containing cell (no transcendental)", () => {
    expect(cellIndex(0)).toBe(0);
    expect(cellIndex(3.999)).toBe(0);
    expect(cellIndex(4)).toBe(1);
    expect(cellIndex(-0.001)).toBe(-1);
    expect(cellIndex(-4)).toBe(-1);
  });

  it("AGENTS.md §4: queryRadius reuses the caller's buffer identity across calls (no per-call allocation)", () => {
    const grid = new SpatialHashGrid();
    grid.insert(h(1), 0, 0);
    grid.insert(h(2), 1, 0);
    const buffer = createCandidateBuffer();

    const first = grid.queryRadius(0, 0, 4, buffer);
    const firstEntries = first.entries;
    const second = grid.queryRadius(0, 0, 4, buffer);
    expect(second.entries).toBe(firstEntries); // same array object, reused
    expect(second).toBe(buffer);
  });
});
