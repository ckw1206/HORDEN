/**
 * `render/effects/status-moments` — the one-shot status moments (`R-30.11`): the shatter as a
 * Freeze ends and the small puff on a Poison tick. L4, headless.
 *
 * Both are effects of the `R-25.4` pool in one set slot of their own, so
 * `VFX_INSTANCES_PER_SET_MAX` bounds how many are live and a body's repeats within
 * `VFX_IMPACT_COALESCE_S` play once. Only a body within `STATUS_FX_RANGE_M` of the player plays one.
 */

import { PHASE_IMPACT, VFX_COLOUR_TOKENS } from "./constants";
import { shapeIndex } from "./layout";
import { SYSTEM_SET } from "./play";
import type { EffectPool } from "./pool";
import { STATUS_FX_RANGE_M } from "./status-looks";

/** `R-30.11` `STATUS_SHATTER_S`: the shatter's length, seconds. */
export const STATUS_SHATTER_S = 0.35;
/** `R-30.11` `STATUS_TICK_PUFF_S`: the Poison tick puff's length, seconds. */
export const STATUS_TICK_PUFF_S = 0.25;

/** The set slot of the status moments, past the system, reward, dash and status-burst slots. */
export const STATUS_MOMENT_SET = SYSTEM_SET + 5;

const MOMENTS = [
  {
    shape: shapeIndex("status_shatter"),
    colour: VFX_COLOUR_TOKENS.indexOf("water"),
    lifeS: STATUS_SHATTER_S,
  },
  {
    shape: shapeIndex("status_poison_tick"),
    colour: VFX_COLOUR_TOKENS.indexOf("poison"),
    lifeS: STATUS_TICK_PUFF_S,
  },
] as const;

/** The moments, as indices of {@link playStatusMoment}. */
export const STATUS_MOMENT = { SHATTER: 0, POISON_TICK: 1 } as const;

/**
 * Play moment `moment` on the body `handle` standing at `(x, y, z)`, the player at `(px, pz)`.
 * `false` out of range, or when the pool drops or coalesces it.
 */
export function playStatusMoment(
  pool: EffectPool,
  moment: number,
  handle: number,
  x: number,
  y: number,
  z: number,
  px: number,
  pz: number,
): boolean {
  const m = MOMENTS[moment];
  if (m === undefined) return false;
  if ((x - px) * (x - px) + (z - pz) * (z - pz) > STATUS_FX_RANGE_M * STATUS_FX_RANGE_M) {
    return false;
  }
  return pool.spawn(
    STATUS_MOMENT_SET,
    m.shape,
    m.colour,
    PHASE_IMPACT,
    m.lifeS,
    x,
    y,
    z,
    0,
    0,
    0,
    1,
    handle * 8 + moment,
    true,
  );
}
