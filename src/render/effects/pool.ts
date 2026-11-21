/**
 * `render/effects/pool` — the pooled skill-effect instances (`09` §6, R-25.4). L4, headless:
 * struct-of-arrays state, no three.js, so the caps are unit-testable.
 *
 * One instance is one phase of one set (or a system effect such as the crit burst). The pool
 * holds `POOL_SKILL_VFX_CAPACITY` instances and admits at most `VFX_SKILL_LIVE_MAX`; past that a
 * request is dropped and counted. At most `VFX_INSTANCES_PER_SET_MAX` of one set are live: past
 * it the oldest of that set is recycled. Impacts of one set on one target within
 * `VFX_IMPACT_COALESCE_S` play once. An impact at the set cap recycles the oldest impact of
 * the set, never its cast, flight or linger. Live instances are dense in `[0, live)`. Nothing here
 * allocates after construction (`AGENTS.md` §4).
 */

import {
  POOL_SKILL_VFX_CAPACITY,
  VFX_IMPACT_COALESCE_S,
  VFX_INSTANCES_PER_SET_MAX,
  VFX_SKILL_LIVE_MAX,
} from "./constants";

export interface EffectPool {
  readonly capacity: number;
  readonly live: number;
  /** Requests refused at the live cap, since construction. */
  readonly dropped: number;
  /** Impacts merged into an earlier one by R-25.4's coalescing. */
  readonly coalesced: number;
  /** Oldest instances recycled at a set's cap. */
  readonly recycled: number;
  readonly setIdx: Int16Array;
  readonly shapeIdx: Uint8Array;
  readonly colourIdx: Uint8Array;
  readonly phase: Uint8Array;
  readonly age: Float32Array;
  readonly life: Float32Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  /** Displacement of a travelling instance from its origin over its life. */
  readonly dx: Float32Array;
  readonly dz: Float32Array;
  readonly yaw: Float32Array;
  readonly scale: Float32Array;
  /**
   * Start an instance; returns `false` when it is dropped or coalesced. `key` identifies the
   * target for coalescing (`impact` instances only; pass `-1` to opt out).
   */
  spawn(
    setIdx: number,
    shapeIdx: number,
    colourIdx: number,
    phase: number,
    lifeS: number,
    x: number,
    y: number,
    z: number,
    dx: number,
    dz: number,
    yaw: number,
    scale: number,
    key: number,
    impact: boolean,
  ): boolean;
  /** Age every instance by `dtSeconds` and release the expired. */
  update(dtSeconds: number): void;
  /** Live instances of `setIdx`. */
  liveOfSet(setIdx: number): number;
  releaseAll(): void;
}

export function createEffectPool(
  liveCap: number = VFX_SKILL_LIVE_MAX,
  capacity: number = POOL_SKILL_VFX_CAPACITY,
): EffectPool {
  const setIdx = new Int16Array(capacity);
  const shapeIdx = new Uint8Array(capacity);
  const colourIdx = new Uint8Array(capacity);
  const phase = new Uint8Array(capacity);
  const age = new Float32Array(capacity);
  const life = new Float32Array(capacity);
  const x = new Float32Array(capacity);
  const y = new Float32Array(capacity);
  const z = new Float32Array(capacity);
  const dx = new Float32Array(capacity);
  const dz = new Float32Array(capacity);
  const yaw = new Float32Array(capacity);
  const scale = new Float32Array(capacity);
  const seq = new Float64Array(capacity);
  const key = new Float64Array(capacity);
  const isImpact = new Uint8Array(capacity);
  let live = 0;
  let dropped = 0;
  let coalesced = 0;
  let recycled = 0;
  let counter = 0;
  const cap = Math.min(liveCap, capacity);

  function release(i: number): void {
    const last = live - 1;
    if (i !== last) {
      setIdx[i] = setIdx[last]!;
      shapeIdx[i] = shapeIdx[last]!;
      colourIdx[i] = colourIdx[last]!;
      phase[i] = phase[last]!;
      age[i] = age[last]!;
      life[i] = life[last]!;
      x[i] = x[last]!;
      y[i] = y[last]!;
      z[i] = z[last]!;
      dx[i] = dx[last]!;
      dz[i] = dz[last]!;
      yaw[i] = yaw[last]!;
      scale[i] = scale[last]!;
      seq[i] = seq[last]!;
      key[i] = key[last]!;
      isImpact[i] = isImpact[last]!;
    }
    // Full reset of the freed slot.
    setIdx[last] = 0;
    shapeIdx[last] = 0;
    colourIdx[last] = 0;
    phase[last] = 0;
    age[last] = 0;
    life[last] = 0;
    x[last] = 0;
    y[last] = 0;
    z[last] = 0;
    dx[last] = 0;
    dz[last] = 0;
    yaw[last] = 0;
    scale[last] = 0;
    seq[last] = 0;
    key[last] = 0;
    isImpact[last] = 0;
    live = last;
  }

  const pool: EffectPool = {
    capacity,
    get live() {
      return live;
    },
    get dropped() {
      return dropped;
    },
    get coalesced() {
      return coalesced;
    },
    get recycled() {
      return recycled;
    },
    setIdx,
    shapeIdx,
    colourIdx,
    phase,
    age,
    life,
    x,
    y,
    z,
    dx,
    dz,
    yaw,
    scale,

    spawn(set, shape, colour, ph, lifeS, px, py, pz, ddx, ddz, yw, sc, k, impact): boolean {
      let ofSet = 0;
      let oldest = -1;
      for (let i = 0; i < live; i += 1) {
        if (setIdx[i] !== set) continue;
        if (
          impact &&
          k >= 0 &&
          isImpact[i] === 1 &&
          key[i] === k &&
          age[i]! < VFX_IMPACT_COALESCE_S
        ) {
          coalesced += 1;
          return false;
        }
        ofSet += 1;
        // An impact recycles only an impact, so a crowd of hits never takes the cast, flight or
        // linger it belongs to (R-25.4).
        if (impact && isImpact[i] !== 1) continue;
        if (oldest < 0 || seq[i]! < seq[oldest]!) oldest = i;
      }
      if (ofSet >= VFX_INSTANCES_PER_SET_MAX && oldest < 0) {
        dropped += 1;
        return false;
      }
      if (ofSet >= VFX_INSTANCES_PER_SET_MAX) {
        release(oldest);
        recycled += 1;
      } else if (live >= cap) {
        dropped += 1;
        return false;
      }
      const i = live;
      setIdx[i] = set;
      shapeIdx[i] = shape;
      colourIdx[i] = colour;
      phase[i] = ph;
      age[i] = 0;
      life[i] = lifeS;
      x[i] = px;
      y[i] = py;
      z[i] = pz;
      dx[i] = ddx;
      dz[i] = ddz;
      yaw[i] = yw;
      scale[i] = sc;
      seq[i] = counter;
      key[i] = k;
      isImpact[i] = impact ? 1 : 0;
      counter += 1;
      live += 1;
      return true;
    },

    update(dt): void {
      const step = dt > 0 ? dt : 0;
      for (let i = live - 1; i >= 0; i -= 1) {
        age[i] = age[i]! + step;
        if (age[i]! >= life[i]!) release(i);
      }
    },

    liveOfSet(set): number {
      let n = 0;
      for (let i = 0; i < live; i += 1) if (setIdx[i] === set) n += 1;
      return n;
    },

    releaseAll(): void {
      while (live > 0) release(live - 1);
    },
  };
  return pool;
}
