/**
 * `sim/spatial/spatial-hash` — the uniform XZ grid of `R-2.10` (10-modules.md
 * §3.1's `sim/spatial`). Owns the
 * dynamic broad-phase: `insert`, `queryRadius` and no more.
 *
 * **Why a grid (`R-2.10`).** "Targeting (R-5.6) and collision broad phase must
 * query this grid; no system may iterate all entities to find neighbours when a
 * radius query suffices." A radius query therefore scales with the cells the
 * query AABB overlaps and the local population — never with world population.
 *
 * **Bounded storage (`R-2.3`, `R-2.4`).** Units never leave the arena, and the
 * largest arena is `ARENA_EXTENT_MAIN`. The grid therefore owns a fixed
 * `GRID_CELLS_PER_AXIS`-square block of buckets, allocated once at construction
 * and indexed by integer cell. A position or query outside that block clamps to
 * the nearest edge cell: results stay exact, because every candidate is still
 * filtered by its own coordinates, and storage cannot grow however far an entry
 * strays.
 *
 * **Determinism (`AGENTS.md` §4, R-2.11, R-16.4).**
 * - Cells are addressed by integer `(cellX, cellZ)` into a dense array. A query
 *   walks the integer cell rectangle in ascending `cellZ` then ascending
 *   `cellX`, so no insertion order can leak into a candidate list.
 * - `queryRadius` returns handles **deduplicated and sorted ascending by
 *   entity index** (R-2.11), into a caller-supplied buffer it does not allocate.
 *   The sort is a stable insertion into a plain array over integer indices — no
 *   `Array.sort` of gameplay results, no transcendental key (R-16.6).
 *
 * **No hot-path allocation (`AGENTS.md` §4).** `queryRadius` writes into the
 * `out` buffer the caller owns and reuses; the grid allocates only when it
 * grows (a larger population than ever before). A caller that keeps one buffer
 * per query site allocates nothing per tick.
 */

import { idx, type EntityHandle } from "@/core/ecs";
import { ARENA_EXTENT_MAIN_M } from "@/content/hazards";

/**
 * The cell edge length of `R-2.10`'s uniform grid, in metres. The rulebook owns
 * the value; this is its single code declaration site.
 */
export const SPATIAL_HASH_CELL_M = 4.0;

/** One inserted entity: its handle and XZ position in metres. */
export interface SpatialEntry {
  handle: EntityHandle;
  x: number;
  z: number;
}

/** The buffer a `queryRadius` call fills. Reused across calls by the caller. */
export interface CandidateBuffer {
  /** Candidate entries in ascending entity index, valid for `length`. */
  readonly entries: SpatialEntry[];
  /** How many of `entries` are valid from this query. */
  length: number;
}

/** Allocate an empty reusable `CandidateBuffer`. */
export function createCandidateBuffer(): CandidateBuffer {
  return { entries: [], length: 0 };
}

/** Floor to the containing grid cell index for a world coordinate (R-2.10). */
export function cellIndex(coord: number): number {
  return Math.floor(coord / SPATIAL_HASH_CELL_M);
}

/**
 * The cell range the grid stores: the origin-centred `ARENA_EXTENT_MAIN` of
 * `R-2.3`, the largest arena. Cells beyond it share the edge cells.
 */
const MIN_CELL = cellIndex(-ARENA_EXTENT_MAIN_M / 2);
const MAX_CELL = cellIndex(ARENA_EXTENT_MAIN_M / 2);
/** Buckets per axis. */
export const GRID_CELLS_PER_AXIS = MAX_CELL - MIN_CELL + 1;
/** Total buckets the grid ever owns. */
export const GRID_CELL_COUNT = GRID_CELLS_PER_AXIS * GRID_CELLS_PER_AXIS;

/** Clamp a cell index into the stored range; a non-finite index lands on the low edge. */
function clampCell(cell: number): number {
  if (!(cell >= MIN_CELL)) return MIN_CELL;
  return cell > MAX_CELL ? MAX_CELL : cell;
}

/** The bucket slot of an in-range cell pair. */
function slotOf(cellX: number, cellZ: number): number {
  return (cellZ - MIN_CELL) * GRID_CELLS_PER_AXIS + (cellX - MIN_CELL);
}

function createBuckets(): SpatialEntry[][] {
  const buckets: SpatialEntry[][] = [];
  for (let i = 0; i < GRID_CELL_COUNT; i += 1) buckets.push([]);
  return buckets;
}

/**
 * The dynamic uniform grid of `R-2.10`, rebuilt each tick by its owner (the
 * collision system's broad phase writes it; targeting reads it). Entries carry
 * their position, so a query never touches the component stores.
 */
export class SpatialHashGrid {
  /**
   * One bucket per stored cell, created once and emptied in place by `clear()`,
   * so a rebuild allocates no bucket. The array's length never changes.
   */
  private readonly cells: SpatialEntry[][] = createBuckets();
  /** Slots of the buckets filled since the last `clear()`; `clear()` resets exactly these. */
  private readonly occupied: number[] = [];
  private occupiedCount = 0;
  /** Run-scoped scratch entries handed out by `insert`, borrowed per rebuild. */
  private readonly pooled: SpatialEntry[] = [];
  private used = 0;

  /** Empty the grid before a rebuild (`R-2.10`: rebuilt every tick). */
  clear(): void {
    for (let i = 0; i < this.occupiedCount; i += 1) {
      this.cells[this.occupied[i]!]!.length = 0;
    }
    this.occupiedCount = 0;
    this.used = 0;
  }

  /**
   * Insert `handle` at `(x, z)`. An entity occupies exactly one cell (its XZ
   * position's floor), so it appears once per rebuild and a query dedups only
   * across query cells, never within one.
   */
  insert(handle: EntityHandle, x: number, z: number): void {
    const slot = slotOf(clampCell(cellIndex(x)), clampCell(cellIndex(z)));
    const bucket = this.cells[slot]!;
    if (bucket.length === 0) {
      // First entry of this rebuild: record the slot so `clear()` can reset it.
      this.occupied[this.occupiedCount] = slot;
      this.occupiedCount += 1;
    }
    bucket.push(this.borrow(handle, x, z));
  }

  /**
   * Gather the entries within `radius` metres of `(x, z)` into `out`, ascending
   * by entity index (R-2.11). The distance test uses **squared** distance
   * against `radius * radius`, so no `sqrt` and no transcendental enters a
   * selection (R-16.6). `out.entries` is reused; no allocation per call when the
   * buffer is large enough.
   */
  queryRadius(x: number, z: number, radius: number, out: CandidateBuffer): CandidateBuffer {
    out.length = 0;
    const r2 = radius * radius;
    const minCellX = clampCell(cellIndex(x - radius));
    const maxCellX = clampCell(cellIndex(x + radius));
    const minCellZ = clampCell(cellIndex(z - radius));
    const maxCellZ = clampCell(cellIndex(z + radius));

    // Walk the clamped integer cell rectangle in a fixed order (ascending
    // cellZ, then cellX). Clamping keeps each stored cell visited once.
    for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ += 1) {
      for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
        const bucket = this.cells[slotOf(cellX, cellZ)]!;
        for (let i = 0; i < bucket.length; i += 1) {
          const entry = bucket[i]!;
          const dx = entry.x - x;
          const dz = entry.z - z;
          // Written as a negated `<=` so a NaN coordinate is excluded, not kept.
          if (!(dx * dx + dz * dz <= r2)) continue;
          insertAscending(out, entry);
        }
      }
    }
    return out;
  }

  /** Borrow a pooled entry object so a rebuild does not allocate per insert. */
  private borrow(handle: EntityHandle, x: number, z: number): SpatialEntry {
    let entry = this.pooled[this.used];
    if (entry === undefined) {
      entry = { handle, x, z };
      this.pooled.push(entry);
    } else {
      entry.handle = handle;
      entry.x = x;
      entry.z = z;
    }
    this.used += 1;
    return entry;
  }
}

/**
 * Insert `entry` into `out` keeping `out.entries` ascending by entity index
 * (`R-2.11`). The key is the slot index, not the packed handle: a recycled slot
 * carries its generation in the high bits, so packed order would put a low slot
 * of a later generation after every generation-0 slot.
 * A stable linear insertion over a small local list: no `Array.sort` on
 * gameplay results (AGENTS.md §4) and no tie-break derived from a sort's
 * comparison stability. Duplicate handles cannot occur (one cell per entity),
 * so no dedup branch is needed.
 */
function insertAscending(out: CandidateBuffer, entry: SpatialEntry): void {
  let at = out.length;
  const key = idx(entry.handle);
  while (at > 0 && idx(out.entries[at - 1]!.handle) > key) {
    out.entries[at] = out.entries[at - 1]!;
    at -= 1;
  }
  out.entries[at] = entry;
  out.length += 1;
}

/** The entity index of an inserted entry (R-2.11's ordering key). */
export function entryIndex(entry: SpatialEntry): number {
  return idx(entry.handle);
}
