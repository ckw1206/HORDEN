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
 * **Determinism (`AGENTS.md` §4, R-2.11, R-16.4).**
 * - Cells are addressed by integer `(cellX, cellZ)` and looked up in a `Map`
 *   keyed by a numeric cell key. The `Map` is **never iterated** for a result:
 *   a query walks the integer cell rectangle in ascending `cellZ` then ascending
 *   `cellX` and looks each cell up, so no insertion/`Map` order can leak into a
 *   candidate list.
 * - `queryRadius` returns handles **deduplicated and sorted ascending by
 *   entity index** (R-2.11), into a caller-supplied buffer it does not allocate.
 *   The sort is a stable insertion into a plain array over integer indices — no
 *   `Array.sort` of gameplay results, no transcendental key (R-16.6).
 *
 * **No hot-path allocation (`AGENTS.md` §4).** `queryRadius` writes into the
 * `out` buffer the caller owns and reuses; the grid allocates only when it
 * grows (a newly occupied cell, a larger population than ever before). A caller
 * that keeps one buffer per query site allocates nothing per tick.
 */

import { idx, type EntityHandle } from "@/core/ecs";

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

/** Pack an integer cell pair into one numeric key (no string keys, no order). */
function cellKey(cellX: number, cellZ: number): number {
  // Cell coordinates are small integers; 2**20 per axis is far beyond any arena
  // (ARENA_EXTENT_MAIN is tens of metres). Packing keeps the key numeric so the
  // Map is lookup-only and never iterated for a result. `1 << 20` is the same
  // exact integer as `2 ** 20`, written as a shift so it is plainly not the
  // `**`/`Math.pow` form R-16.6 forbids in sim (value unchanged: 1048576).
  return cellZ * (1 << 20) + cellX;
}

/**
 * The dynamic uniform grid of `R-2.10`, rebuilt each tick by its owner (the
 * collision system's broad phase writes it; targeting reads it). Entries carry
 * their position, so a query never touches the component stores.
 */
export class SpatialHashGrid {
  /**
   * Cell key -> the entries whose XZ position floors into that cell. A bucket
   * outlives `clear()`: it is emptied in place and refilled by the next rebuild,
   * so a cell occupied on consecutive ticks costs no allocation. The map holds
   * one bucket per cell ever occupied: nothing evicts a bucket, so it is
   * unbounded in principle and bounded in practice only by where entities can
   * be.
   */
  private readonly cells = new Map<number, SpatialEntry[]>();
  /** Keys of the buckets filled since the last `clear()`; `clear()` resets exactly these. */
  private readonly occupied: number[] = [];
  private occupiedCount = 0;
  /** Run-scoped scratch entries handed out by `insert`, borrowed per rebuild. */
  private readonly pooled: SpatialEntry[] = [];
  private used = 0;

  /** Empty the grid before a rebuild (`R-2.10`: rebuilt every tick). */
  clear(): void {
    for (let i = 0; i < this.occupiedCount; i += 1) {
      this.cells.get(this.occupied[i]!)!.length = 0;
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
    const key = cellKey(cellIndex(x), cellIndex(z));
    let bucket = this.cells.get(key);
    if (bucket === undefined) {
      bucket = [];
      this.cells.set(key, bucket);
    }
    if (bucket.length === 0) {
      // First entry of this rebuild: record the key so `clear()` can reset it.
      this.occupied[this.occupiedCount] = key;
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
    const minCellX = cellIndex(x - radius);
    const maxCellX = cellIndex(x + radius);
    const minCellZ = cellIndex(z - radius);
    const maxCellZ = cellIndex(z + radius);

    // Walk the integer cell rectangle in a fixed order (ascending cellZ, then
    // cellX). Map insertion order is never consulted.
    for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ += 1) {
      for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
        const bucket = this.cells.get(cellKey(cellX, cellZ));
        if (bucket === undefined) continue;
        for (const entry of bucket) {
          const dx = entry.x - x;
          const dz = entry.z - z;
          if (dx * dx + dz * dz > r2) continue;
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
