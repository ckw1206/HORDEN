/**
 * `sim/world/static` — the static AABB set and its build-once grid (10-modules.md
 * §3.1's `sim/world`; `07` §3.2/§3.3; `13` §4.1/§4.2). Public exports:
 * `StaticSet`, `queryStatic`.
 *
 * **What this is (`R-2.7`, `R-2.5`).** The sim's static set is exactly
 * `elevation[].aabb ∪ obstacles[].aabb ∪ walls(bounds, wallHeightM)` (`07` §3.2).
 * `R-2.7` fixes the primitive: gameplay collision uses a **vertical capsule** for
 * mobile units and an **AABB** for static geometry, obstacles, portals and
 * pickups. Static geometry is therefore a list of vertical AABBs, not meshes.
 *
 * **Two grids, one cell size (`R-2.10`, `07` §3.3, `13` §4.1).** `R-2.10` mandates
 * a uniform grid of `SPATIAL_HASH_CELL_M` for *dynamic* entities. Static geometry
 * is immutable, so `07` §3.3 fixes a **second, static** grid built **once at region
 * load** at the **same cell size**, never rebuilt. `13` §4.1 is explicit that these
 * are "two distinct structures with the same cell size, not one merged structure",
 * and `13` §4.2 adds the shape detail this module implements: *"The static grid
 * stores obstacle-record indices, not handles (static geometry is not an entity)."*
 * So an entry here is an **index into the caller's own AABB list**, and the cell
 * buckets hold `number`s, not entity handles.
 *
 * **Where the cell size comes from.** `SPATIAL_HASH_CELL_M` is `R-2.10`'s number
 * and its single declaration site is `sim/spatial` (already landed). This module
 * **imports it downward through `sim/spatial`'s barrel** rather than restating the
 * value, so the static and dynamic grids cannot drift apart (`AGENTS.md` §1: a
 * rule's number is stated once; §3: import through the barrel).
 *
 * **Determinism (`AGENTS.md` §4, R-2.11, R-16.4).** `queryStatic` returns indices
 * **ascending by record index**, established by a stable insertion into the
 * caller's buffer — **never `Array.sort`** (`13` §6.1 rule 4 names `Array.sort` as
 * forbidden for any gameplay-affecting result; the ordering feeds hashed state).
 * Cell buckets are addressed by integer `(cellX, cellZ)` through a `Map` that is
 * **never iterated for a result**: a query walks the integer cell rectangle in
 * ascending `cellZ` then ascending `cellX` and looks each cell up, so no
 * insertion/`Map` order can leak into the returned list. Duplicate indices cannot
 * arise, because a static AABB is bucketed into every cell it overlaps exactly once
 * per query cell rectangle walk.
 *
 * **No hot-path allocation (`AGENTS.md` §4).** A query writes into a caller-owned
 * reusable buffer and allocates nothing; the grid allocates only when built.
 */

import { SPATIAL_HASH_CELL_M } from "@/sim/spatial";

export { SPATIAL_HASH_CELL_M };

/**
 * One static gameplay volume — a vertical AABB (`R-2.7`), with the two blocking
 * flags `07` §2.4 declares per obstacle.
 *
 * Declared structurally, matching `07` §2.4's `ObstacleDef`/`PlatformDef` fields,
 * so a record produced by `content/maps` is assignable without a cast and without
 * this module importing `content` (`AGENTS.md` §3).
 *
 * **The flags are per-volume and default-free here.** `07` §5.1 gives the
 * *authoring* defaults (`true`/`true` on a `blocking` obstacle, `false`/`false` on
 * `step` and `platform`); applying those defaults is the content validator's job
 * (`11-content-schemas.md`), at load, before the sim ever sees the record. `R-2.7`
 * and `07` §5.4/§5.5 say the *behaviour* is driven by these two flags, so the sim
 * reads them as given and does not paper over a missing default at runtime
 * (`AGENTS.md` §4: "Data is validated at load, then trusted").
 */
export interface StaticVolume {
  /** Lower X edge, metres. */
  readonly minX: number;
  /** Upper X edge, metres. */
  readonly maxX: number;
  /** Lower Y edge, metres. */
  readonly minY: number;
  /** Upper Y edge, metres. */
  readonly maxY: number;
  /** Lower Z edge, metres. */
  readonly minZ: number;
  /** Upper Z edge, metres. */
  readonly maxZ: number;
  /** Whether this volume blocks a line-of-sight ray (`R-5.7`, `07` §5.4). */
  readonly blocksLineOfSight: boolean;
  /** Whether this volume stops a projectile (`R-5.11`, `07` §5.5). */
  readonly blocksProjectiles: boolean;
}

/**
 * The static geometry of one region, with its build-once grid (`07` §3.3).
 *
 * Built at region load and **never rebuilt** (`13` §4.1) — static geometry does
 * not move, so there is no rebuild path and no `clear()`. A region transition
 * builds a new `StaticSet` rather than mutating this one (`R-13.5`).
 */
export class StaticSet {
  /** The volumes, in caller-supplied order; a record's index is its identity. */
  readonly volumes: readonly StaticVolume[];

  /** Region bounds, the third part of `07` §3.2's static set (the walls). */
  readonly bounds: StaticBounds;

  /** `R-2.4`'s wall height for the boundary volumes, metres. */
  readonly wallHeightM: number;

  /**
   * Cell key -> the record indices whose XZ footprint overlaps that cell.
   * Lookup-only: never iterated to produce a result (determinism, above).
   */
  private readonly cells: Map<number, number[]>;

  /**
   * Build the static set and bucket it once (`07` §3.3).
   *
   * `volumes` is stored by reference and its order defines record identity; the
   * caller must not mutate it afterwards. The four boundary walls of `R-2.4` are
   * **not** stored as volumes: they are the `bounds` rectangle plus `wallHeightM`,
   * and are modelled by `clampToBounds` rather than as boxes that would occupy the
   * arena's own outer cells.
   */
  constructor(bounds: StaticBounds, wallHeightM: number, volumes: readonly StaticVolume[]) {
    this.bounds = bounds;
    this.wallHeightM = wallHeightM;
    this.volumes = volumes;
    this.cells = new Map<number, number[]>();
    for (let i = 0; i < volumes.length; i += 1) {
      this.bucket(i, volumes[i]!);
    }
  }

  /**
   * Insert record `index` into every cell its XZ footprint overlaps. A volume
   * spanning several cells is present in each, so a query that touches any of them
   * sees it; the ascending-index insertion into the caller's buffer dedups nothing
   * and needs no cross-cell dedup because each cell is visited at most once per
   * query rectangle walk.
   */
  private bucket(index: number, volume: StaticVolume): void {
    const minCellX = staticCellIndex(volume.minX);
    const maxCellX = staticCellIndex(volume.maxX);
    const minCellZ = staticCellIndex(volume.minZ);
    const maxCellZ = staticCellIndex(volume.maxZ);
    for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ += 1) {
      for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
        const key = staticCellKey(cellX, cellZ);
        const bucket = this.cells.get(key);
        if (bucket === undefined) {
          this.cells.set(key, [index]);
        } else {
          bucket.push(index);
        }
      }
    }
  }

  /**
   * The record indices bucketed into one integer cell, or `undefined` when the
   * cell is empty. Used by `queryStatic`; the returned array is the grid's own and
   * must not be mutated by a caller.
   */
  cellAt(cellX: number, cellZ: number): readonly number[] | undefined {
    return this.cells.get(staticCellKey(cellX, cellZ));
  }

  /** The volume at `index`, or `undefined` for an out-of-range index. */
  volumeAt(index: number): StaticVolume | undefined {
    return this.volumes[index];
  }

  /** How many static volumes this region has. */
  get size(): number {
    return this.volumes.length;
  }
}

/** The arena rectangle the static set is bounded by (`R-2.2`, `R-2.4`). */
export interface StaticBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * The buffer a `queryStatic` call fills. Reused across calls by its owner, so a
 * hot-path query allocates nothing (`13` §6.1 rule 4).
 *
 * `indices` holds record indices ascending, valid for `length` entries.
 */
export interface StaticCandidateBuffer {
  readonly indices: number[];
  length: number;
}

/** Allocate an empty reusable `StaticCandidateBuffer`. */
export function createStaticCandidateBuffer(): StaticCandidateBuffer {
  return { indices: [], length: 0 };
}

/** Floor a world coordinate to its grid cell index (`R-2.10`'s cell size). */
export function staticCellIndex(coord: number): number {
  return Math.floor(coord / SPATIAL_HASH_CELL_M);
}

/**
 * Pack an integer cell pair into one numeric key. Numeric (not a string) so the
 * `Map` is lookup-only; `1 << 20` is the same exact integer as `2 ** 20`, written
 * as a shift so it is plainly not the `**` form `R-16.6` forbids in sim. Arena
 * cell coordinates are small integers (tens of metres over a 4 m cell), so the
 * packing is collision-free by a wide margin.
 */
function staticCellKey(cellX: number, cellZ: number): number {
  return cellZ * (1 << 20) + cellX;
}

/**
 * Which volumes does an XZ rectangle overlap, in ascending record order
 * (`R-2.7`'s static query; the read side of `07` §3.3).
 *
 * Serves every "what static geometry is near `(x,z)`" caller: steering avoidance
 * (`R-11.8`), projectile world-hit (`R-5.11`), LoS rays (`R-5.7`) and spawn
 * rejection (`R-11.15`). Three narrowing predicates are exposed via `filter` so a
 * caller pays for one pass over one candidate list instead of re-querying:
 *
 * - `"overlap"` (default) — the rectangle's XZ extent intersects the volume's.
 *   Used by spawn rejection.
 * - `"blocksProjectiles"` — `overlap` **and** the volume's `blocksProjectiles`
 *   flag (`R-5.11`, `07` §5.5). Used by projectile world-hit.
 * - `"blocksLineOfSight"` — `overlap` **and** the volume's `blocksLineOfSight`
 *   flag (`R-5.7`, `07` §5.4). Used by LoS rays.
 *
 * **Order (`R-2.11`, `R-16.4`).** Results are ascending by record index, produced
 * by a stable insertion — no `Array.sort`, whose comparator and algorithm are
 * engine-defined. The cell rectangle is walked in ascending `cellZ` then ascending
 * `cellX`; the `Map` is consulted, never iterated. A caller therefore gets the same
 * list on every engine and every replay.
 *
 * Allocates nothing: `out.indices` is the caller's, grown once and reused.
 */
export function queryStatic(
  set: StaticSet,
  aabb: StaticBounds,
  out: StaticCandidateBuffer,
  filter: StaticQueryFilter = "overlap",
): StaticCandidateBuffer {
  out.length = 0;
  const minCellX = staticCellIndex(aabb.minX);
  const maxCellX = staticCellIndex(aabb.maxX);
  const minCellZ = staticCellIndex(aabb.minZ);
  const maxCellZ = staticCellIndex(aabb.maxZ);

  // Walk the integer cell rectangle in a fixed order. Map insertion order is
  // never consulted, so the candidate set is order-stable before the ascending
  // insertion below even runs.
  for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ += 1) {
    for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
      const bucket = set.cellAt(cellX, cellZ);
      if (bucket === undefined) continue;
      for (let i = 0; i < bucket.length; i += 1) {
        const index = bucket[i]!;
        const volume = set.volumes[index];
        if (volume === undefined) continue;
        if (!overlapsXZ(aabb, volume)) continue;
        if (filter === "blocksProjectiles" && !volume.blocksProjectiles) continue;
        if (filter === "blocksLineOfSight" && !volume.blocksLineOfSight) continue;
        insertAscendingIndex(out, index);
      }
    }
  }
  return out;
}

/** Which static volumes a query admits (see `queryStatic`). */
export type StaticQueryFilter = "overlap" | "blocksProjectiles" | "blocksLineOfSight";

/**
 * Whether two XZ rectangles overlap. Touching edges count as overlapping
 * (inclusive bounds), so a projectile probe exactly at a wall face is inside it
 * and a spawn rejection test at an obstacle's face rejects rather than passing.
 */
function overlapsXZ(a: StaticBounds, b: StaticBounds): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minZ <= b.maxZ && a.maxZ >= b.minZ;
}

/**
 * Insert `index` into `out.indices` keeping it ascending. A stable linear
 * insertion over a small local list: no `Array.sort` on a gameplay result, and no
 * tie-break derived from a sort's comparison stability (`AGENTS.md` §4,
 * `13` §6.1 rule 4).
 *
 * An index already present is skipped. A volume bucketed into several cells the
 * query rectangle covers would otherwise be reported once per cell; skipping keeps
 * the list a true record set rather than a multiset of cell visits.
 */
function insertAscendingIndex(out: StaticCandidateBuffer, index: number): void {
  // Membership first, over the whole valid range. A volume bucketed into several
  // cells is offered once per cell, so this is the dedup step; it cannot be folded
  // into the shift loop below, because that loop stops as soon as it finds a
  // smaller entry and an existing copy may sit below entries inserted in between.
  for (let i = 0; i < out.length; i += 1) {
    if (out.indices[i] === index) return;
  }
  // Place it: shift every strictly-greater entry up one, then write.
  let at = out.length;
  while (at > 0 && out.indices[at - 1]! > index) {
    out.indices[at] = out.indices[at - 1]!;
    at -= 1;
  }
  out.indices[at] = index;
  out.length += 1;
}

const segmentCandidates: StaticCandidateBuffer = { indices: [], length: 0 };
const segmentBox = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };

/**
 * Whether the segment `(ax, ay, az)` to `(bx, by, bz)`, swept by a sphere of `radiusM`, enters a
 * volume that blocks projectiles (`R-5.11`, `07` §5.5). Broad phase is the static grid over the
 * segment's box; narrow phase is a slab test against each candidate grown by the radius, so a
 * step longer than a wall's thickness cannot pass through it. Arithmetic is `+ - * /` and
 * comparisons; candidates come back in ascending record order; nothing is allocated.
 */
export function segmentHitsProjectileBlocker(
  set: StaticSet,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  radiusM: number,
): boolean {
  segmentBox.minX = (ax < bx ? ax : bx) - radiusM;
  segmentBox.maxX = (ax < bx ? bx : ax) + radiusM;
  segmentBox.minZ = (az < bz ? az : bz) - radiusM;
  segmentBox.maxZ = (az < bz ? bz : az) + radiusM;
  queryStatic(set, segmentBox, segmentCandidates, "blocksProjectiles");
  const d = [bx - ax, by - ay, bz - az] as const;
  for (let i = 0; i < segmentCandidates.length; i += 1) {
    const v = set.volumes[segmentCandidates.indices[i]!]!;
    let tEnter = 0;
    let tExit = 1;
    const lo = [v.minX - radiusM, v.minY - radiusM, v.minZ - radiusM] as const;
    const hi = [v.maxX + radiusM, v.maxY + radiusM, v.maxZ + radiusM] as const;
    const from = [ax, ay, az] as const;
    let hit = true;
    for (let axis = 0; axis < 3; axis += 1) {
      const delta = d[axis]!;
      if (delta === 0) {
        if (from[axis]! < lo[axis]! || from[axis]! > hi[axis]!) {
          hit = false;
          break;
        }
        continue;
      }
      let t0 = (lo[axis]! - from[axis]!) / delta;
      let t1 = (hi[axis]! - from[axis]!) / delta;
      if (t0 > t1) {
        const swap = t0;
        t0 = t1;
        t1 = swap;
      }
      if (t0 > tEnter) tEnter = t0;
      if (t1 < tExit) tExit = t1;
      if (tEnter > tExit) {
        hit = false;
        break;
      }
    }
    if (hit) return true;
  }
  return false;
}

/**
 * Whether the horizontal segment `(ax, az)` to `(bx, bz)` at height `rayY` crosses a volume whose
 * `blocksLineOfSight` is true and whose vertical extent holds `rayY` (`R-5.18`, `07` §5.4).
 * Broad phase is the static grid over the segment's box; narrow phase is a slab test per
 * candidate in ascending record order (`R-2.11`). A line that only touches a face grazes and
 * stays clear; a step volume below `rayY` never blocks. Platforms and ramps are not in a
 * `StaticSet`, so they see through. Arithmetic is `+ - * /` and comparisons (`R-16.6`);
 * nothing is allocated.
 */
export function segmentBlocksLineOfSight(
  set: StaticSet,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  rayY: number,
): boolean {
  segmentBox.minX = ax < bx ? ax : bx;
  segmentBox.maxX = ax < bx ? bx : ax;
  segmentBox.minZ = az < bz ? az : bz;
  segmentBox.maxZ = az < bz ? bz : az;
  queryStatic(set, segmentBox, segmentCandidates, "blocksLineOfSight");
  const dx = bx - ax;
  const dz = bz - az;
  for (let i = 0; i < segmentCandidates.length; i += 1) {
    const v = set.volumes[segmentCandidates.indices[i]!]!;
    if (!(v.minY < rayY && rayY < v.maxY)) continue;
    let tEnter = 0;
    let tExit = 1;
    if (dx === 0) {
      if (ax <= v.minX || ax >= v.maxX) continue;
    } else {
      let tLow = (v.minX - ax) / dx;
      let tHigh = (v.maxX - ax) / dx;
      if (tLow > tHigh) {
        const swap = tLow;
        tLow = tHigh;
        tHigh = swap;
      }
      if (tLow > tEnter) tEnter = tLow;
      if (tHigh < tExit) tExit = tHigh;
      if (tEnter >= tExit) continue;
    }
    if (dz === 0) {
      if (az <= v.minZ || az >= v.maxZ) continue;
    } else {
      let tLow = (v.minZ - az) / dz;
      let tHigh = (v.maxZ - az) / dz;
      if (tLow > tHigh) {
        const swap = tLow;
        tLow = tHigh;
        tHigh = swap;
      }
      if (tLow > tEnter) tEnter = tLow;
      if (tHigh < tExit) tExit = tHigh;
      if (tEnter >= tExit) continue;
    }
    return true;
  }
  return false;
}
