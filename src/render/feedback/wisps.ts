/**
 * `render/feedback/wisps` — the pooled Essence wisps (`09` §15.2, R-24.6). L4, headless.
 *
 * A wisp arcs from the award's world position to the player over `ESSENCE_WISP_FLIGHT_S` and
 * is released. It is the picture of an award already banked, not a pickup. At most
 * `ESSENCE_WISP_LIVE_MAX` are live; past it the newest is dropped and counted. Nothing here
 * allocates after construction (`AGENTS.md` §4).
 */

import {
  ESSENCE_WISP_FLIGHT_S,
  ESSENCE_WISP_LIVE_MAX,
  ESSENCE_WISP_TIER_LARGE,
  ESSENCE_WISP_TIER_MEDIUM,
} from "./rules";

/** Presentation choices (no rule IDs): the arc's height and each tier's size, metres. */
export const WISP_ARC_M = 1.2;
export const WISP_SIZE_M: readonly number[] = [0.18, 0.26, 0.36];
/** Most trail orbs behind a wisp, the large tier's: a tier draws `1 + tier` of them (R-24.6, R-24.15). */
export const WISP_TRAIL_ORBS = 3;
/** `R-24.15` `WISP_PULSE_AMP`: the wisp's size swing either side of 1, a fraction. */
export const WISP_PULSE_AMP = 0.25;
/** `R-24.15` `WISP_PULSE_HZ`, hertz. */
export const WISP_PULSE_HZ = 9;
/** `R-24.15` `WISP_HALO_SCALE`: the halo's size against the wisp's. */
export const WISP_HALO_SCALE = 2.4;

/** R-24.6 — the size tier of a wisp of `amount` Essence: 0 small, 1 medium, 2 large. */
export function wispTier(amount: number): number {
  if (amount < ESSENCE_WISP_TIER_MEDIUM) return 0;
  if (amount < ESSENCE_WISP_TIER_LARGE) return 1;
  return 2;
}

export interface WispPool {
  readonly live: number;
  /** Wisps refused at the live cap, since construction. */
  readonly dropped: number;
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly age: Float32Array;
  readonly tier: Uint8Array;
  /** Start a wisp at a world position; returns `false` when dropped at the cap. */
  spawn(x: number, z: number, amount: number): boolean;
  update(dtSeconds: number): void;
  releaseAll(): void;
}

export function createWispPool(liveCap: number = ESSENCE_WISP_LIVE_MAX): WispPool {
  const x = new Float32Array(liveCap);
  const z = new Float32Array(liveCap);
  const age = new Float32Array(liveCap);
  const tier = new Uint8Array(liveCap);
  let live = 0;
  let dropped = 0;

  function release(i: number): void {
    const last = live - 1;
    if (i !== last) {
      x[i] = x[last]!;
      z[i] = z[last]!;
      age[i] = age[last]!;
      tier[i] = tier[last]!;
    }
    x[last] = 0;
    z[last] = 0;
    age[last] = 0;
    tier[last] = 0;
    live = last;
  }

  return {
    get live() {
      return live;
    },
    get dropped() {
      return dropped;
    },
    x,
    z,
    age,
    tier,
    spawn(px, pz, amount): boolean {
      if (live >= liveCap) {
        dropped += 1;
        return false;
      }
      x[live] = px;
      z[live] = pz;
      age[live] = 0;
      tier[live] = wispTier(amount);
      live += 1;
      return true;
    },
    update(dt): void {
      const step = dt > 0 ? dt : 0;
      for (let i = live - 1; i >= 0; i -= 1) {
        age[i] = age[i]! + step;
        if (age[i]! >= ESSENCE_WISP_FLIGHT_S) release(i);
      }
    },
    releaseAll(): void {
      while (live > 0) release(live - 1);
    },
  };
}
