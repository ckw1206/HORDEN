/**
 * `render/scene/feel` — the headless pieces of the camera feel and the reward loop's presentation
 * (`09` §5.7, §15.4; `R-4.10`, `R-24.12`, `R-24.13`, `R-28.10`, `R-28.12`). L4: numbers in, numbers
 * out, nothing allocated after construction, nothing read from sim state beyond the snapshot rows
 * it is handed.
 */

import { MESH_KIND, type RenderSnapshot } from "@/core/contracts";
import type { HeadPoint } from "@/render/feedback";
import {
  CAM_DENSITY_HIGH,
  CAM_DENSITY_LOW,
  CAM_DENSITY_RADIUS_M,
  RUN_END_BEAT_DEFEAT_S,
  RUN_END_BEAT_VICTORY_S,
  RUN_END_CLEAR_INNER_M,
  RUN_END_CLEAR_OUTER_M,
  RUN_END_SLOW_IN_S,
  RUN_END_TIME_SCALE,
  XP_MAGNET_ARC_AMP_M,
  XP_MAGNET_ARC_RADIUS_M,
  XP_MAGNET_LIFT_M,
} from "./feel-rules";
import { MATRIX_FLOATS, type InstancePool } from "./instance-pool";
import { SHADOW_INSTANCES_MAX } from "./scene-config";
import { ENTITY_LANES } from "./snapshot-bridge";
import { VISUALS, visualIndexForMeshKind } from "./visuals";

/** A cue limiter: at most one cue per `minIntervalS` of the caller's render clock. */
export interface RateLimiter {
  /** `true` and the cue is taken when `nowS` is at least the interval past the last taken one. */
  take(nowS: number): boolean;
  /** Cues refused since the last reset. */
  readonly refused: number;
  reset(): void;
}

/** `R-24.13`, `R-24.14`, `R-28.10`: build a limiter of `minIntervalS`. */
export function createRateLimiter(minIntervalS: number): RateLimiter {
  const last = new Float64Array(1).fill(-1e9);
  let refused = 0;
  return {
    take(nowS: number): boolean {
      if (nowS - last[0]! < minIntervalS) {
        refused += 1;
        return false;
      }
      last[0] = nowS;
      return true;
    },
    get refused(): number {
      return refused;
    },
    reset(): void {
      last[0] = -1e9;
      refused = 0;
    },
  };
}

/** Which mesh-kind lanes count as a crowd member (`R-4.10`): a non-boss enemy. */
const IS_CROWD = new Uint8Array(VISUALS.length);
for (let i = 0; i < VISUALS.length; i += 1) {
  const v = VISUALS[i]!;
  IS_CROWD[i] = v.cls === "enemy" && !v.boss ? 1 : 0;
}

/**
 * `R-4.10`: the crowd near `(px, pz)` as `0..1`: the enemies within `CAM_DENSITY_RADIUS_M`,
 * from `CAM_DENSITY_LOW` (0) to `CAM_DENSITY_HIGH` (1). Reads the packed rows in place.
 */
export function crowdDensity(
  entities: Float32Array,
  handles: Float64Array,
  px: number,
  pz: number,
): number {
  const r2 = CAM_DENSITY_RADIUS_M * CAM_DENSITY_RADIUS_M;
  let n = 0;
  for (let i = 0; i < handles.length; i += 1) {
    const base = i * ENTITY_LANES;
    if (IS_CROWD[visualIndexForMeshKind(entities[base + 5]!)] === 0) continue;
    const dx = entities[base + 1]! - px;
    const dz = entities[base + 3]! - pz;
    if (dx * dx + dz * dz <= r2) n += 1;
  }
  if (n <= CAM_DENSITY_LOW) return 0;
  if (n >= CAM_DENSITY_HIGH) return 1;
  return (n - CAM_DENSITY_LOW) / (CAM_DENSITY_HIGH - CAM_DENSITY_LOW);
}

/**
 * `R-28.14`: the height of a body's head above the ground, `heightM` tall at whole size, when the
 * run-end clearing has shrunk it to the share `k` (`1` for a body not cleared): damage numbers and
 * hit effects placed at the head follow the body down.
 */
export function clearedHeadY(baseY: number, heightM: number, k: number): number {
  return baseY + heightM * k;
}

/**
 * A hit's anchor: the head of `handle` in `snap` (R-24.1, R-24.3), written to `out`; `false` when
 * the handle is in neither the entity rows nor the player. An entity's head follows its body down
 * by the run-end clearing factor `scaleOf(handle)` (`R-28.14`); the player is never cleared.
 */
export function headInSnapshot(
  snap: Readonly<RenderSnapshot>,
  handle: number,
  scaleOf: (handle: number) => number,
  out: HeadPoint,
): boolean {
  const handles = snap.entityHandles;
  const lanes = snap.entities;
  for (let i = 0; i < handles.length; i += 1) {
    if (handles[i] !== handle) continue;
    const base = i * ENTITY_LANES;
    const visual = VISUALS[visualIndexForMeshKind(lanes[base + 5]!)]!;
    out.x = lanes[base + 1]!;
    out.y = clearedHeadY(lanes[base + 2]!, visual.liftM + visual.heightM, scaleOf(handle));
    out.z = lanes[base + 3]!;
    out.index = lanes[base]!;
    return true;
  }
  if (handle === snap.player.handle) {
    const visual = VISUALS[MESH_KIND.PLAYER]!;
    out.x = snap.player.x;
    out.y = snap.player.y + visual.liftM + visual.heightM;
    out.z = snap.player.z;
    out.index = 0;
    return true;
  }
  return false;
}

/**
 * The hit-anchor lookup the run renderer reads: {@link headInSnapshot} bound to `crowdClear`'s
 * factors, so a head follows its body down (R-28.14). The closure is built once; a call allocates
 * nothing.
 */
export function createHeadLookup(
  crowdClear: CrowdClear,
): (snap: Readonly<RenderSnapshot>, handle: number, out: HeadPoint) => boolean {
  return (snap, handle, out) => headInSnapshot(snap, handle, crowdClear.scaleOf, out);
}

/** Entity slots the clearing table keys (a handle's index modulo this, checked against the handle). */
const CLEAR_SLOTS = 4096;

/**
 * `R-28.14`: the factor `k` each cleared body was drawn at this frame, by entity handle (this
 * frame's only: {@link clearCrowdAround} empties the table first), so what is
 * drawn for a body (status sprites, a telegraph decal) follows the body. {@link clearCrowdAround}
 * is the one place `k` is decided; the others only read it through {@link CrowdClear.scaleOf}.
 */
export interface CrowdClear {
  /** The body's share of whole size this frame: `1` for any handle not cleared, and for the null handle (a death ghost's row has none). */
  readonly scaleOf: (handle: number) => number;
  /** Forget every factor (a new run, or a frame with no clearing). A no-op when none is held. */
  reset(): void;
}

interface CrowdClearTable extends CrowdClear {
  set(handle: number, k: number): void;
}

/** Build the table (allocates once). */
export function createCrowdClear(): CrowdClear {
  const handles = new Float64Array(CLEAR_SLOTS);
  const factors = new Float32Array(CLEAR_SLOTS);
  let dirty = false;
  const slotOf = (handle: number): number => (handle % 4294967296) & (CLEAR_SLOTS - 1);
  const table: CrowdClearTable = {
    scaleOf(handle: number): number {
      const slot = slotOf(handle);
      return handle !== 0 && handles[slot] === handle ? factors[slot]! : 1;
    },
    set(handle: number, k: number): void {
      if (handle === 0) return;
      const slot = slotOf(handle);
      handles[slot] = handle;
      factors[slot] = k;
      dirty = true;
    },
    reset(): void {
      if (!dirty) return;
      handles.fill(0);
      dirty = false;
    },
  };
  return table;
}

/** Shadow rows already shrunk in this call, so two stacked bodies take two shadows (allocated once). */
const SHADOW_TAKEN = new Uint8Array(SHADOW_INSTANCES_MAX);

/** Scale the two ground-plane axes of a blob shadow's matrix (`composeInstanceMatrix(…, 0, r, 1, r)`). */
function scaleShadowRow(m: Float32Array, o: number, k: number): void {
  m[o] = m[o]! * k;
  m[o + 1] = m[o + 1]! * k;
  m[o + 2] = m[o + 2]! * k;
  m[o + 8] = m[o + 8]! * k;
  m[o + 9] = m[o + 9]! * k;
  m[o + 10] = m[o + 10]! * k;
}

/**
 * `R-28.14`: clear the crowd around the player for the run-end beat. Every crowd member (a non-boss
 * enemy, `R-4.10`) in `pools` and `farPools` within `RUN_END_CLEAR_OUTER_M` of `(px, pz)` is shrunk
 * about its own origin by `k = 1 − progress × (1 − t)`, where `t` runs from 0 at
 * `RUN_END_CLEAR_INNER_M` to 1 at the outer distance, so by the end of the beat nothing stands
 * between the eye and the fallen player and the ring's edge eases out. The body's blob shadow
 * (`R-28.1`, written by the bridge into `shadows` at the body's own ground position, with no link
 * back to the row) is shrunk by the same `k` in the same step, so a cleared body leaves no shadow
 * behind: the shadow whose centre is the body's `(x, z)` is the one taken, once. `k` is also
 * recorded under the body's handle in `clear`, which the status sprites and the telegraph decals
 * read, so nothing drawn for a cleared enemy is left floating where it stood. The rows are the
 * bridge's, rebuilt every drawn frame, so the next run's rows are whole; the table is emptied at the
 * start of every call, so it holds this frame's factors only and a body that has left the ring is
 * back at whole size for everything drawn for it. The caller must not apply it to a held frame,
 * which redraws rows already shrunk. Returns how many bodies were shrunk. Allocates nothing.
 */
export function clearCrowdAround(
  pools: readonly (InstancePool | null)[],
  farPools: readonly (InstancePool | null)[],
  shadows: InstancePool | null,
  clear: CrowdClear | null,
  px: number,
  pz: number,
  progress: number,
): number {
  clear?.reset();
  if (!(progress > 0)) return 0;
  const outer2 = RUN_END_CLEAR_OUTER_M * RUN_END_CLEAR_OUTER_M;
  const span = RUN_END_CLEAR_OUTER_M - RUN_END_CLEAR_INNER_M;
  const share = progress < 1 ? progress : 1;
  if (shadows !== null) SHADOW_TAKEN.fill(0, 0, Math.min(shadows.live, SHADOW_TAKEN.length));
  let shrunk = 0;
  for (let set = 0; set < 2; set += 1) {
    const lanes = set === 0 ? pools : farPools;
    for (let lane = 0; lane < lanes.length; lane += 1) {
      if (IS_CROWD[lane] === 0) continue;
      const pool = lanes[lane];
      if (pool === null || pool === undefined) continue;
      const m = pool.matrices;
      for (let slot = 0; slot < pool.live; slot += 1) {
        const o = slot * MATRIX_FLOATS;
        const bx = m[o + 12]!;
        const bz = m[o + 14]!;
        const dx = bx - px;
        const dz = bz - pz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= outer2) continue;
        const t = Math.min(1, Math.max(0, (Math.sqrt(d2) - RUN_END_CLEAR_INNER_M) / span));
        const k = 1 - share * (1 - t);
        m[o] = m[o]! * k;
        m[o + 1] = m[o + 1]! * k;
        m[o + 2] = m[o + 2]! * k;
        m[o + 4] = m[o + 4]! * k;
        m[o + 5] = m[o + 5]! * k;
        m[o + 6] = m[o + 6]! * k;
        m[o + 8] = m[o + 8]! * k;
        m[o + 9] = m[o + 9]! * k;
        m[o + 10] = m[o + 10]! * k;
        shrunk += 1;
        if (clear !== null) (clear as CrowdClearTable).set(pool.ids[slot]!, k);
        if (shadows === null) continue;
        const sm = shadows.matrices;
        const limit = Math.min(shadows.live, SHADOW_TAKEN.length);
        for (let s = 0; s < limit; s += 1) {
          const so = s * MATRIX_FLOATS;
          if (SHADOW_TAKEN[s] === 1 || sm[so + 12] !== bx || sm[so + 14] !== bz) continue;
          SHADOW_TAKEN[s] = 1;
          scaleShadowRow(sm, so, k);
          break;
        }
      }
    }
  }
  return shrunk;
}

/** The lane of the XP orbs. */
export const XP_ORB_LANE = visualIndexForMeshKind(MESH_KIND.XP_ORB);

/**
 * `R-24.12`: bend the XP orbs near the player into arcs. Each orb within `XP_MAGNET_ARC_RADIUS_M`
 * of `(px, pz)` is moved sideways by `XP_MAGNET_ARC_AMP_M × sin(πt)` and up by
 * `XP_MAGNET_LIFT_M × sin(πt)`, with `t = 1 − distance / radius`, so the swing is zero at the rim
 * and at the player and the orb arrives where the sim put it. The side is its entity handle's
 * parity, so it never flips as other orbs come and go. Returns how many orbs were bent.
 */
export function bendXpOrbs(pool: InstancePool, px: number, pz: number): number {
  const m = pool.matrices;
  let bent = 0;
  for (let slot = 0; slot < pool.live; slot += 1) {
    const o = slot * MATRIX_FLOATS;
    const dx = px - m[o + 12]!;
    const dz = pz - m[o + 14]!;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist >= XP_MAGNET_ARC_RADIUS_M || dist < 1e-3) continue;
    const t = 1 - dist / XP_MAGNET_ARC_RADIUS_M;
    const swing = Math.sin(Math.PI * t);
    const side = pool.ids[slot]! % 2 === 0 ? 1 : -1;
    // Perpendicular to the way to the player, in the ground plane.
    m[o + 12] = m[o + 12]! + (-dz / dist) * side * XP_MAGNET_ARC_AMP_M * swing;
    m[o + 14] = m[o + 14]! + (dx / dist) * side * XP_MAGNET_ARC_AMP_M * swing;
    m[o + 13] = m[o + 13]! + XP_MAGNET_LIFT_M * swing;
    bent += 1;
  }
  return bent;
}

/** How a run ended, for the presentation beat. */
export const RUN_END_KIND = { NONE: 0, VICTORY: 1, DEFEAT: 2 } as const;
export type RunEndKind = (typeof RUN_END_KIND)[keyof typeof RUN_END_KIND];

/** The beat's length for `kind`, seconds (`R-28.12`); `0` for none. */
export function runEndBeatS(kind: RunEndKind): number {
  return kind === RUN_END_KIND.VICTORY
    ? RUN_END_BEAT_VICTORY_S
    : kind === RUN_END_KIND.DEFEAT
      ? RUN_END_BEAT_DEFEAT_S
      : 0;
}

/** The run-end presentation beat (`R-28.12`): the slow presentation clock and the push-in. */
export interface RunEndBeat {
  readonly kind: RunEndKind;
  /** Seconds into the beat, held at its length once it is over. */
  readonly elapsedS: number;
  /** The beat has run its length. */
  readonly done: boolean;
  /** The presentation clock's rate now: 1 outside a beat, down to `RUN_END_TIME_SCALE` inside it. */
  readonly timeScale: number;
  /** The push-in's progress, `0..1`, eased; held at 1 after the beat. */
  readonly pushIn: number;
  /** Begin a beat. Under `reducedMotion` the clock stays at 1 and nothing pushes in; the hold stays. */
  start(kind: RunEndKind, reducedMotion: boolean): void;
  /** Advance by `dtSeconds` of real frame time. */
  step(dtSeconds: number): void;
  /** Forget the beat (a new run). */
  reset(): void;
}

/** Build the beat. */
export function createRunEndBeat(): RunEndBeat {
  let kind: RunEndKind = RUN_END_KIND.NONE;
  let elapsed = 0;
  let calm = false;
  const smooth = (t: number): number => t * t * (3 - 2 * t);
  return {
    get kind(): RunEndKind {
      return kind;
    },
    get elapsedS(): number {
      return elapsed;
    },
    get done(): boolean {
      return kind !== RUN_END_KIND.NONE && elapsed >= runEndBeatS(kind);
    },
    get timeScale(): number {
      if (kind === RUN_END_KIND.NONE || calm || elapsed >= runEndBeatS(kind)) return 1;
      const k = smooth(Math.min(1, elapsed / RUN_END_SLOW_IN_S));
      return 1 + (RUN_END_TIME_SCALE - 1) * k;
    },
    get pushIn(): number {
      if (kind === RUN_END_KIND.NONE || calm) return 0;
      return smooth(Math.min(1, elapsed / runEndBeatS(kind)));
    },
    start(next: RunEndKind, reducedMotion: boolean): void {
      if (kind !== RUN_END_KIND.NONE) return;
      kind = next;
      elapsed = 0;
      calm = reducedMotion;
    },
    step(dtSeconds: number): void {
      if (kind === RUN_END_KIND.NONE || !(dtSeconds > 0)) return;
      const length = runEndBeatS(kind);
      elapsed = elapsed + dtSeconds < length ? elapsed + dtSeconds : length;
    },
    reset(): void {
      kind = RUN_END_KIND.NONE;
      elapsed = 0;
      calm = false;
    },
  };
}
