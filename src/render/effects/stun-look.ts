/**
 * `render/effects/stun-look` — how a stunned player reads (`R-30.8`, `09` §6). L4, headless.
 *
 * The body is multiplied toward `STUN_TINT_MULT`, a small icon hangs above the head at
 * `STUN_ICON_SIZE_M`, and the tint pulses with period `STUN_PULSE_PERIOD_TICKS`. Under
 * `reduceMotion` the pulse period is 0: the tint is steady and the icon neither turns nor flickers
 * (`R-14.11`: the stun itself is unchanged). Presentation only; the stun is the `Player` row's.
 */

/** `R-30.8` — the colour multiplier of a stunned player's body at full, linear RGB. */
export const STUN_TINT_MULT: readonly [number, number, number] = [0.6, 0.6, 1.0];
/** `R-30.8` — the stun icon's size in metres. */
export const STUN_ICON_SIZE_M = 0.7;
/** `R-30.8` — the tint's pulse period in sim ticks; `0` (steady) under `reduceMotion`. */
export const STUN_PULSE_PERIOD_TICKS = 20;
/** Presentation choice (no rule ID): how far the pulse eases the tint back toward the plain body, `[0, 1]`. */
export const STUN_PULSE_DEPTH = 0.5;

/** The pulse period in force: `STUN_PULSE_PERIOD_TICKS`, or 0 under `reduceMotion`. */
export function stunPulsePeriod(reduceMotion: boolean): number {
  return reduceMotion ? 0 : STUN_PULSE_PERIOD_TICKS;
}

/**
 * The strength of the tint at `tick`, `[1 - STUN_PULSE_DEPTH, 1]`; exactly 1 when the period is 0.
 * A function of the tick, never a clock (`09` §8.1).
 */
export function stunStrength(tick: number, reduceMotion: boolean): number {
  const period = stunPulsePeriod(reduceMotion);
  if (period === 0) return 1;
  const phase = (tick % period) / period;
  return 1 - STUN_PULSE_DEPTH * 0.5 * (1 - Math.cos(phase * Math.PI * 2));
}

/** Write the body's colour multiplier at `tick` into `out` (`[r, g, b]`): `STUN_TINT_MULT` eased by `stunStrength`. */
export function stunTintAt(tick: number, reduceMotion: boolean, out: number[]): void {
  const s = stunStrength(tick, reduceMotion);
  out[0] = 1 + (STUN_TINT_MULT[0] - 1) * s;
  out[1] = 1 + (STUN_TINT_MULT[1] - 1) * s;
  out[2] = 1 + (STUN_TINT_MULT[2] - 1) * s;
}
