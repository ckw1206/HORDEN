/**
 * `render/game/interpolate` — the `R-2.12` snapshot interpolator: it holds the
 * **previous** published snapshot's packed rows and blends them with the current
 * one by `alpha` (`02` §9.1, `09` §4.2). L4, headless — no DOM, no WebGL — so the
 * interpolation is unit-testable and its falsifiable properties (handle-matched
 * blending, no cross-life blend) are checked without a canvas (`AGENTS.md` §4).
 *
 * **Interpolation is render-only and one-directional.** `02` §3.4: *"Interpolation
 * blends the previous and current tick's transform in the render layer; the sim
 * never writes an interpolated value and render never writes a sim value."*
 * Nothing in this module can reach `sim`: it reads two `RenderSnapshot` values and
 * writes into its own buffers.
 *
 * **Matching is by the lossless handle, never by row position or slot index.**
 * `09` §4.2: matching is by the packed `handle` lane so *"a recycled slot never
 * blends one entity's old position into another's new one"*. `RenderSnapshot`
 * publishes that handle in a parallel `Float64Array` (`entityHandles`) precisely
 * because a binary32 lane cannot carry a 48-bit handle (`R-16.7`,
 * `core/contracts`). This module therefore compares `Float64` handles and never
 * guesses from `entities[base + 0]`'s f32 slot index.
 *
 * **What it does about rows only in one snapshot.** An entity present only in
 * `curr` (spawned this batch) is drawn at its `curr` transform with no blend; one
 * present only in `prev` (despawned) is drawn at its `prev` transform. Both cases
 * are reported as flags on the row rather than being silently mixed, so the
 * driver can apply `09` §4.2's `PRES_SPAWN_FADE_S` fade and a test can assert the
 * count of each (`14` §15.2's vacuity discipline: a control that cannot produce a
 * "spawned-only" row has not tested the branch).
 *
 * **No allocation per frame (`09` §4.4, `AGENTS.md` §4).** The staged row
 * buffers, the index map and the scratch are all allocated once by
 * {@link createInterpolator} at run start and reused; {@link interpolate} writes
 * only. The row count is exposed as a scalar, so no `.slice()`/`.map()` view is
 * built per frame.
 */

import type { RenderSnapshot } from "@/core/contracts";

/** The lanes per packed entity row (`02` §9.1, `core/contracts`). */
export const ENTITY_LANES = 7;

/**
 * One interpolated draw row. A **staging** record: the interpolator writes these
 * in place and the driver reads them within the frame. Mutable and reused, so a
 * steady population allocates nothing per frame.
 */
export interface InterpolatedRow {
  /** The packed `R-16.7` handle; exact, from `entityHandles`. */
  handle: number;
  /** Interpolated X in metres (`R-2.12`). */
  x: number;
  /** Interpolated Y in metres. */
  y: number;
  /** Interpolated Z in metres. */
  z: number;
  /** Shortest-arc interpolated yaw in radians (`09` §4.2). */
  rotY: number;
  /** The mesh-kind lane, copied from `curr` (presentation, never blended). */
  meshKind: number;
  /** The tint lane, copied from `curr` (presentation, never blended). */
  tint: number;
  /**
   * `1` when the row appeared only in `curr` (spawned this batch), else `0`. The
   * driver fades it in (`09` §4.2's `PRES_SPAWN_FADE_S`); a test asserts this is
   * reachable, or the spawn branch is dead code.
   */
  spawned: number;
  /**
   * `1` when the row appeared only in `prev` (despawned this batch), else `0`. The
   * driver fades it out at its last known transform.
   */
  despawned: number;
}

/** The interpolator's published state for one frame. */
export interface InterpolatedFrame {
  /** How many rows {@link InterpolatedFrame.rows} currently holds. */
  readonly count: number;
  /**
   * The staged rows, `count` valid. Reused across frames: a caller reads it
   * within the frame it asked for and copies anything it keeps.
   */
  readonly rows: readonly InterpolatedRow[];
  /** Rows that were present in both snapshots and blended. */
  readonly blendedCount: number;
  /** Rows present only in the current snapshot (spawned). */
  readonly spawnedCount: number;
  /** Rows present only in the previous snapshot (despawned). */
  readonly despawnedCount: number;
  /** Whether a previous snapshot was available at all (`alpha` is ignored if not). */
  readonly hadPrevious: boolean;
}

/** The render-side interpolator (`09` §4.2). */
export interface SnapshotInterpolator {
  /**
   * Blend `curr` against the previously supplied snapshot by `alpha`, writing the
   * result into the reusable frame. The first call after construction (or after
   * {@link SnapshotInterpolator.reset}) has no previous snapshot and reports
   * `hadPrevious: false`, drawing every row unblended.
   *
   * `alpha` is `RenderSnapshot.alpha` (`R-2.12`), taken from the snapshot rather
   * than from a second argument so the two can never disagree.
   */
  push(curr: Readonly<RenderSnapshot>): InterpolatedFrame;
  /** Drop the retained previous snapshot (e.g. a new run). */
  reset(): void;
  /** The rows retained from the last {@link SnapshotInterpolator.push}. */
  readonly frame: InterpolatedFrame;
}

/**
 * Growable, reused staging storage. `rows` grows by doubling in lockstep with the
 * handle arrays so the two never drift; after warm-up a steady population
 * allocates nothing.
 */
interface Stage {
  rows: InterpolatedRow[];
  prevHandles: Float64Array;
  /**
   * The previous snapshot's raw lane values, copied out of the snapshot. The
   * snapshot's own arrays are **reused across publishes** (double-buffered, `02`
   * §9.1), so retaining a reference to them would silently read the *next*
   * frame's data — the M4 `forEachRow` scratch-retention defect in a different
   * guise (`M7-KICKOFF` §4B.1). Copying into our own buffer is the fix.
   */
  prevLanes: Float32Array;
  prevCount: number;
  /** Scratch: `curr` handle -> row index, so a match is O(1) per row. */
  matchIndex: Int32Array;
}

/**
 * Create the interpolator. Capacity is a **hint**, not a cap: the stage grows if a
 * batch is larger, and a grow is a one-off allocation, not a per-frame cost.
 */
export function createInterpolator(capacityHint = 1024): SnapshotInterpolator {
  const stage: Stage = {
    rows: [],
    prevHandles: new Float64Array(0),
    prevLanes: new Float32Array(0),
    prevCount: 0,
    matchIndex: new Int32Array(0),
  };
  growRows(stage, Math.max(1, capacityHint));
  // Per-slot `matchIndex` slots must cover the *current* row count, which the
  // first push learns; start at the hint and grow there.
  stage.matchIndex = new Int32Array(Math.max(1, capacityHint));

  const frame: {
    count: number;
    rows: InterpolatedRow[];
    blendedCount: number;
    spawnedCount: number;
    despawnedCount: number;
    hadPrevious: boolean;
  } = {
    count: 0,
    rows: stage.rows,
    blendedCount: 0,
    spawnedCount: 0,
    despawnedCount: 0,
    hadPrevious: false,
  };

  return {
    get frame(): InterpolatedFrame {
      return frame;
    },

    reset(): void {
      stage.prevCount = 0;
      frame.count = 0;
      frame.blendedCount = 0;
      frame.spawnedCount = 0;
      frame.despawnedCount = 0;
      frame.hadPrevious = false;
    },

    push(curr: Readonly<RenderSnapshot>): InterpolatedFrame {
      const alpha = curr.alpha;
      const count = Math.floor(curr.entities.length / ENTITY_LANES);
      if (count > stage.rows.length) growRows(stage, count);
      if (count > stage.matchIndex.length) stage.matchIndex = new Int32Array(count);
      if (count > stage.prevHandles.length) growPrev(stage, count);

      const hadPrevious = stage.prevCount > 0 || frame.hadPrevious;
      const lanes = curr.entities;
      const handles = curr.entityHandles;

      // Pass 1: index the previous handles so a current row finds its counterpart
      // by packed handle (R-16.7), never by slot position. Sentinel `-1` marks
      // "not yet matched", which is what makes the despawned count exact rather
      // than inferred.
      const matchIndex = stage.matchIndex;
      for (let i = 0; i < stage.prevCount; i += 1) matchIndex[i] = -1;

      let blended = 0;
      let spawned = 0;

      // Pass 2: walk the current rows in their published ascending order
      // (`R-2.11`) and blend each against its previous counterpart.
      for (let i = 0; i < count; i += 1) {
        const base = i * ENTITY_LANES;
        const handle = handles[i]!;
        const cx = lanes[base + 1]!;
        const cy = lanes[base + 2]!;
        const cz = lanes[base + 3]!;
        const crot = lanes[base + 4]!;
        const meshKind = lanes[base + 5]!;
        const tint = lanes[base + 6]!;

        const previousSlot = hadPrevious ? findPrevious(stage, handle) : -1;

        const row = stage.rows[i]!;
        row.handle = handle;
        row.meshKind = meshKind;
        row.tint = tint;
        if (previousSlot >= 0) {
          const pbase = previousSlot * ENTITY_LANES;
          row.x = lerpAt(stage.prevLanes[pbase + 1]!, cx, alpha);
          row.y = lerpAt(stage.prevLanes[pbase + 2]!, cy, alpha);
          row.z = lerpAt(stage.prevLanes[pbase + 3]!, cz, alpha);
          row.rotY = angleLerpAt(stage.prevLanes[pbase + 4]!, crot, alpha);
          row.spawned = 0;
          row.despawned = 0;
          // Mark matched so the despawn sweep does not count it twice.
          markMatched(stage, previousSlot);
          blended += 1;
        } else {
          // Spawned this batch: drawn at its current transform, no blend (09 §4.2).
          row.x = cx;
          row.y = cy;
          row.z = cz;
          row.rotY = crot;
          row.spawned = hadPrevious ? 1 : 0;
          row.despawned = 0;
          if (hadPrevious) spawned += 1;
        }
      }

      // Pass 3: rows that were in `prev` and matched nothing in `curr` were
      // despawned this batch. They are drawn at their last known transform.
      let despawned = 0;
      if (hadPrevious) {
        for (let p = 0; p < stage.prevCount; p += 1) {
          if (isMatched(stage, p)) continue;
          if (count + despawned >= stage.rows.length) growRows(stage, count + despawned + 1);
          const pbase = p * ENTITY_LANES;
          const row = stage.rows[count + despawned]!;
          row.handle = stage.prevHandles[p]!;
          row.x = stage.prevLanes[pbase + 1]!;
          row.y = stage.prevLanes[pbase + 2]!;
          row.z = stage.prevLanes[pbase + 3]!;
          row.rotY = stage.prevLanes[pbase + 4]!;
          row.meshKind = stage.prevLanes[pbase + 5]!;
          row.tint = stage.prevLanes[pbase + 6]!;
          row.spawned = 0;
          row.despawned = 1;
          despawned += 1;
        }
      }

      // Retain this snapshot's lanes as the next call's `prev`, copied — never by
      // reference (the snapshot's arrays are reused across publishes).
      const total = count * ENTITY_LANES;
      for (let i = 0; i < total; i += 1) stage.prevLanes[i] = lanes[i]!;
      for (let i = 0; i < count; i += 1) stage.prevHandles[i] = handles[i]!;
      stage.prevCount = count;

      frame.count = count + despawned;
      frame.rows = stage.rows;
      frame.blendedCount = blended;
      frame.spawnedCount = spawned;
      frame.despawnedCount = despawned;
      frame.hadPrevious = hadPrevious;
      return frame;
    },
  };
}

/**
 * Find the previous row index carrying `handle`, or `-1`.
 *
 * A linear scan bounded by the previous row count. At `R-11.14`'s ceiling
 * (250 enemies + 900 projectiles = 1150 rows) this is ~1150 comparisons per frame
 * — inside `PERF_RENDER_SUBMIT_BUDGET_MS` (`13` §2.1) and, more importantly,
 * **allocation-free**, which is the binding constraint here (`09` §4.4). It is
 * deliberately *not* a `Map`: `AGENTS.md` §4 bans `Map`/`Set` iteration for
 * gameplay-affecting results, and while render is outside the determinism domain,
 * a per-frame `Map` insert would be an allocation on the hot path.
 *
 * The scan stops at the first match. Handles are unique within a snapshot (each
 * live slot carries exactly one row, `R-2.11`), so "first" and "only" coincide.
 */
function findPrevious(stage: Stage, handle: number): number {
  const prev = stage.prevHandles;
  for (let p = 0; p < stage.prevCount; p += 1) {
    if (prev[p] === handle) return p;
  }
  return -1;
}

/**
 * Matched-marking for the despawn sweep.
 *
 * `matchIndex` holds `-1` (unmatched) or the `curr` row index that consumed the
 * previous slot. Using a stored index rather than a parallel `Uint8Array` keeps
 * one scratch buffer instead of two and makes "matched" checkable as `>= 0`.
 */
function markMatched(stage: Stage, previousSlot: number): void {
  stage.matchIndex[previousSlot] = 1;
}

/** Whether previous slot `p` was consumed by a current row. */
function isMatched(stage: Stage, p: number): boolean {
  return stage.matchIndex[p]! >= 0;
}

/** Blend two positions (`R-2.12`). */
function lerpAt(prev: number, curr: number, alpha: number): number {
  return prev + (curr - prev) * alpha;
}

/**
 * Blend two yaws along the shortest arc (`09` §4.2). A plain `lerp` here is the
 * defect this exists to prevent: an entity crossing ±π would spin ~359° in one
 * frame instead of turning a few degrees.
 */
function angleLerpAt(prev: number, curr: number, alpha: number): number {
  let delta = curr - prev;
  const twoPi = Math.PI * 2;
  while (delta > Math.PI) delta -= twoPi;
  while (delta < -Math.PI) delta += twoPi;
  return prev + delta * alpha;
}

/** Grow the row staging and its retained-lane buffers to hold `capacity` rows. */
function growRows(stage: Stage, capacity: number): void {
  if (capacity <= stage.rows.length) return;
  for (let i = stage.rows.length; i < capacity; i += 1) {
    stage.rows[i] = {
      handle: 0,
      x: 0,
      y: 0,
      z: 0,
      rotY: 0,
      meshKind: 0,
      tint: 0,
      spawned: 0,
      despawned: 0,
    };
  }
}

/** Grow the retained previous-snapshot copies. */
function growPrev(stage: Stage, capacity: number): void {
  const handles = new Float64Array(capacity);
  handles.set(stage.prevHandles.subarray(0, stage.prevCount));
  stage.prevHandles = handles;
  const lanes = new Float32Array(capacity * ENTITY_LANES);
  lanes.set(stage.prevLanes.subarray(0, stage.prevCount * ENTITY_LANES));
  stage.prevLanes = lanes;
}
