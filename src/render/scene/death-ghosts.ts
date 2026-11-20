/**
 * `render/scene/death-ghosts` — the death ghost pool of `R-28.2`. L4, headless.
 *
 * An enemy the sim kills leaves the snapshot the same tick, so nothing would show it die. A
 * ghost keeps the enemy's last drawn row — its matrix, colour and joint pose, copied from its
 * lane's pool the moment `EntityDied` arrives — and replays it for `DEATH_GHOST_S`: the row
 * widens while it flattens and then shrinks to nothing, flashing at the start. Ghosts are
 * written back into the same lane pool each frame, so they draw through the lane's own mesh
 * and add no draw call.
 *
 * The pool is a ring of `DEATH_GHOST_POOL_MAX` records. A death past the cap drops the oldest
 * ghost; every ghost has the same life, so the expired ones are always the leading run. A
 * released record is zeroed in full. A ghost is a picture only: it is not an entity and the
 * sim never sees it (`09` §6.6).
 */

import { HIT_FLASH_GAIN_TIERS, PRES_HIT_FLASH_S } from "@/render/models";
import {
  ACT_CLIP,
  ACT_FLOATS,
  COLOR_FLOATS,
  MATRIX_FLOATS,
  POSE_FLOATS,
  type InstancePool,
} from "./instance-pool";
import { DEATH_GHOST_POOL_MAX, DEATH_GHOST_S, DEATH_GHOST_WIDEN } from "./scene-config";

/** `R-27.19`: the fraction of a clip ghost's life after which it shrinks away. */
export const ENEMY_GHOST_SHRINK_FROM = 0.6;

/** The ghost pool. */
export interface DeathGhosts {
  /** Ghosts alive. */
  readonly live: number;
  /** The most ghosts alive at once (`DEATH_GHOST_POOL_MAX`). */
  readonly capacity: number;
  /** Ghosts started since the last {@link DeathGhosts.reset}. */
  readonly spawned: number;
  /** Ghosts dropped for want of room since the last reset. */
  readonly dropped: number;
  /**
   * Start a ghost of the row drawn for `handle` in lane `lane`, found in its near pool or, failing
   * that, its far pool (`far`). Returns `false` when the lane did not draw that handle last frame.
   */
  spawn(
    handle: number,
    lane: number,
    pools: readonly InstancePool[],
    far: readonly (InstancePool | null)[],
  ): boolean;
  /** Age every ghost by `dtSeconds` and release the expired. */
  step(dtSeconds: number): void;
  /**
   * Write every live ghost's row into its lane pool (the far pool for a row that was coarse). A
   * lane `baked[lane]` is nonzero for plays its model's death clip over the ghost's life instead
   * of flattening (`R-27.19`).
   */
  emit(
    pools: readonly InstancePool[],
    far: readonly (InstancePool | null)[],
    baked?: ArrayLike<number>,
  ): void;
  /** Release every ghost. */
  reset(): void;
}

/** Build a pool of `capacity` ghosts. */
export function createDeathGhosts(capacity: number = DEATH_GHOST_POOL_MAX): DeathGhosts {
  const matrices = new Float32Array(capacity * MATRIX_FLOATS);
  const colors = new Float32Array(capacity * COLOR_FLOATS);
  const poses = new Float32Array(capacity * POSE_FLOATS);
  const lanes = new Int16Array(capacity);
  const coarse = new Uint8Array(capacity);
  const ages = new Float64Array(capacity);
  let head = 0;
  let count = 0;
  let spawned = 0;
  let dropped = 0;
  const flashGain = HIT_FLASH_GAIN_TIERS.normal;

  const wrap = (i: number): number => (i >= capacity ? i - capacity : i);

  /** Zero ring slot `s` in full. */
  const release = (s: number): void => {
    matrices.fill(0, s * MATRIX_FLOATS, (s + 1) * MATRIX_FLOATS);
    colors.fill(0, s * COLOR_FLOATS, (s + 1) * COLOR_FLOATS);
    poses.fill(0, s * POSE_FLOATS, (s + 1) * POSE_FLOATS);
    lanes[s] = 0;
    coarse[s] = 0;
    ages[s] = 0;
  };

  /** The slot of `handle` in `pool`'s live rows, or `-1`. */
  const find = (pool: InstancePool, handle: number): number => {
    const ids = pool.ids;
    for (let i = 0, n = pool.live; i < n; i += 1) if (ids[i] === handle) return i;
    return -1;
  };

  return {
    get live(): number {
      return count;
    },
    capacity,
    get spawned(): number {
      return spawned;
    },
    get dropped(): number {
      return dropped;
    },

    spawn(handle, lane, pools, far): boolean {
      const near = pools[lane];
      if (near === undefined) return false;
      let source: InstancePool = near;
      let slot = find(near, handle);
      let isCoarse = 0;
      if (slot < 0) {
        const farPool = far[lane];
        if (farPool === null || farPool === undefined) return false;
        slot = find(farPool, handle);
        if (slot < 0) return false;
        source = farPool;
        isCoarse = 1;
      }
      if (count === capacity) {
        // The ring is full: the oldest ghost gives up its slot.
        release(head);
        head = wrap(head + 1);
        count -= 1;
        dropped += 1;
      }
      const s = wrap(head + count);
      count += 1;
      spawned += 1;
      for (let k = 0; k < MATRIX_FLOATS; k += 1) {
        matrices[s * MATRIX_FLOATS + k] = source.matrices[slot * MATRIX_FLOATS + k]!;
      }
      for (let k = 0; k < COLOR_FLOATS; k += 1) {
        colors[s * COLOR_FLOATS + k] = source.colors[slot * COLOR_FLOATS + k]!;
      }
      for (let k = 0; k < POSE_FLOATS; k += 1) {
        poses[s * POSE_FLOATS + k] = source.poses[slot * POSE_FLOATS + k]!;
      }
      lanes[s] = lane;
      coarse[s] = isCoarse;
      ages[s] = 0;
      return true;
    },

    step(dtSeconds: number): void {
      if (!(dtSeconds > 0)) return;
      for (let i = 0; i < count; i += 1) {
        const s = wrap(head + i);
        ages[s] = ages[s]! + dtSeconds;
      }
      while (count > 0 && ages[head]! >= DEATH_GHOST_S) {
        release(head);
        head = wrap(head + 1);
        count -= 1;
      }
    },

    emit(pools, far, baked): void {
      for (let i = 0; i < count; i += 1) {
        const s = wrap(head + i);
        const pool = coarse[s] === 1 ? far[lanes[s]!] : pools[lanes[s]!];
        if (pool === null || pool === undefined) continue;
        const slot = pool.acquire();
        if (slot < 0) continue;
        const t = Math.min(1, ages[s]! / DEATH_GHOST_S);
        // Flatten fast, then vanish; widen over the first quarter, then shrink away with it. A
        // lane with a death clip plays it instead and only shrinks over its last part (R-27.19).
        const clip = baked !== undefined && baked[lanes[s]!] === 1;
        const fade =
          t < ENEMY_GHOST_SHRINK_FROM
            ? 0
            : (t - ENEMY_GHOST_SHRINK_FROM) / (1 - ENEMY_GHOST_SHRINK_FROM);
        const sy = clip ? 1 - fade * fade : (1 - t) * (1 - t);
        const widen = clip ? 1 : 1 + (DEATH_GHOST_WIDEN - 1) * Math.min(1, t * 4);
        const sxz = clip ? 1 - fade * fade : widen * (1 - t * t);
        const from = s * MATRIX_FLOATS;
        const to = slot * MATRIX_FLOATS;
        // Scale each column of the row's matrix in world axes about its translation.
        for (let c = 0; c < 3; c += 1) {
          pool.matrices[to + c * 4] = matrices[from + c * 4]! * sxz;
          pool.matrices[to + c * 4 + 1] = matrices[from + c * 4 + 1]! * sy;
          pool.matrices[to + c * 4 + 2] = matrices[from + c * 4 + 2]! * sxz;
          pool.matrices[to + c * 4 + 3] = 0;
        }
        pool.matrices[to + 12] = matrices[from + 12]!;
        pool.matrices[to + 13] = matrices[from + 13]!;
        pool.matrices[to + 14] = matrices[from + 14]!;
        pool.matrices[to + 15] = 1;
        const left = 1 - ages[s]! / PRES_HIT_FLASH_S;
        const gain = left > 0 ? 1 + flashGain * left : 1;
        for (let k = 0; k < COLOR_FLOATS; k += 1) {
          pool.colors[slot * COLOR_FLOATS + k] = colors[s * COLOR_FLOATS + k]! * gain;
        }
        for (let k = 0; k < POSE_FLOATS; k += 1) {
          pool.poses[slot * POSE_FLOATS + k] = poses[s * POSE_FLOATS + k]!;
        }
        if (clip) {
          const a = slot * ACT_FLOATS;
          pool.acts[a] = ACT_CLIP.death;
          pool.acts[a + 1] = t;
          pool.acts[a + 2] = 1;
        }
      }
    },

    reset(): void {
      for (let i = 0; i < count; i += 1) release(wrap(head + i));
      head = 0;
      count = 0;
      spawned = 0;
      dropped = 0;
    },
  };
}
