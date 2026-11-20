/**
 * `render/scene/instance-pool` — a fixed-capacity pool of instance slots (`09` §4.4,
 * `13` §5.5). L4, headless.
 *
 * One pool backs one `InstancedMesh`: it owns the matrix and colour arrays the mesh
 * reads, sized once from the kind's cap rule. A frame releases every slot, then
 * acquires one per drawn row; at capacity {@link InstancePool.acquire} returns `-1` and
 * the caller drops the row and counts it (the drop-and-count policy of `13` §3). Nothing
 * here grows or allocates after construction.
 */

import { ENEMY_CLIP_INDEX } from "@/render/models";

/** Floats per instance matrix (a column-major 4×4). */
export const MATRIX_FLOATS = 16;

/** Floats per instance colour (linear RGB). */
export const COLOR_FLOATS = 3;

/**
 * Floats per instance pose: `(walkPhase, walkAmount, hitFraction, idlePhase)`, the four
 * numbers a jointed model's vertex shader turns into joint angles (`R-27.3`).
 */
export const POSE_FLOATS = 4;

/**
 * Floats per instance act: `(clip, time, weight, 0)`, the one-shot clip a baked enemy lane lays
 * over its gait (`R-27.18`); all zero for a lane with no baked model.
 */
export const ACT_FLOATS = 4;

/** `R-27.18`: the act clips an instance can carry, as `acts[0]` (the clip's index in the shader's table). */
export const ACT_CLIP = {
  none: 0,
  attack: ENEMY_CLIP_INDEX.attack,
  death: ENEMY_CLIP_INDEX.death,
} as const;

/** One fixed-capacity pool of instance slots. */
export interface InstancePool {
  /** Slot count, fixed at creation. */
  readonly capacity: number;
  /** Slots acquired since the last release. */
  readonly live: number;
  /** Requests refused at capacity since the last release. */
  readonly dropped: number;
  /** Instance matrices, `capacity × 16` floats; a slot's matrix is at `slot × 16`. */
  readonly matrices: Float32Array;
  /** Instance colours, `capacity × 3` floats; a slot's colour is at `slot × 3`. */
  readonly colors: Float32Array;
  /** Instance poses, `capacity × 4` floats (`POSE_FLOATS`); all zero for a model with no joints. */
  readonly poses: Float32Array;
  /** Instance acts, `capacity × 4` floats (`ACT_FLOATS`); all zero unless a baked lane writes them. */
  readonly acts: Float32Array;
  /**
   * The entity handle each live slot was emitted for, `capacity` values: a render-only motion
   * that must stay with one entity as rows come and go keys on it, not on the slot.
   */
  readonly ids: Float64Array;
  /** Take the next free slot, or `-1` when the pool is full. */
  acquire(): number;
  /** Release every slot and clear what they held. */
  releaseAll(): void;
}

/** Build a pool of `capacity` slots (`capacity ≥ 1`). */
export function createInstancePool(capacity: number): InstancePool {
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new RangeError(`render/scene: pool capacity must be a whole number ≥ 1, got ${capacity}`);
  }
  const matrices = new Float32Array(capacity * MATRIX_FLOATS);
  const colors = new Float32Array(capacity * COLOR_FLOATS);
  const poses = new Float32Array(capacity * POSE_FLOATS);
  const acts = new Float32Array(capacity * ACT_FLOATS);
  const ids = new Float64Array(capacity);
  let live = 0;
  let dropped = 0;

  return {
    capacity,
    get live(): number {
      return live;
    },
    get dropped(): number {
      return dropped;
    },
    matrices,
    colors,
    poses,
    acts,
    ids,
    acquire(): number {
      if (live >= capacity) {
        dropped += 1;
        return -1;
      }
      const slot = live;
      live += 1;
      return slot;
    },
    releaseAll(): void {
      // A full reset: the released range is zeroed so no stale transform survives.
      matrices.fill(0, 0, live * MATRIX_FLOATS);
      colors.fill(0, 0, live * COLOR_FLOATS);
      poses.fill(0, 0, live * POSE_FLOATS);
      acts.fill(0, 0, live * ACT_FLOATS);
      ids.fill(0, 0, live);
      live = 0;
      dropped = 0;
    },
  };
}
