/**
 * `render/world/telegraph-config` — the numbers and colour tokens of the attack telegraphs
 * (`R-30`, `09` §8). L4, headless. Every value is the rulebook's; the colours are named tokens so
 * the lighting and grading can re-balance them here without touching the decal code.
 */

/** `R-30.1` `TELEGRAPH_ATTACK_ROWS_MAX`: the most attack rows the publisher writes. */
export const TELEGRAPH_ATTACK_ROWS_MAX = 32;
/** `R-30.5` `TELEGRAPH_DECAL_CAP`: live telegraph decals, all shapes. */
export const TELEGRAPH_DECAL_CAP = 64;
/** `R-30.2` `TELEGRAPH_PULSE_PERIOD_TICKS`: the rim's pulse period. */
export const TELEGRAPH_PULSE_PERIOD_TICKS = 24;
/** `R-30.2` `TELEGRAPH_PULSE_DEPTH`: how far the rim's brightness swings, as a fraction. */
export const TELEGRAPH_PULSE_DEPTH = 0.35;
/** `R-30.2` `TELEGRAPH_START_FLASH_TICKS`: the rim flash when a telegraph appears. */
export const TELEGRAPH_START_FLASH_TICKS = 8;
/** `R-30.2` `TELEGRAPH_BURST_TICKS`: the eruption burst after an attack lands. */
export const TELEGRAPH_BURST_TICKS = 14;
/** `R-30.2` `TELEGRAPH_CANCEL_FADE_TICKS`: the fade of a telegraph whose attack was interrupted. */
export const TELEGRAPH_CANCEL_FADE_TICKS = 6;
/** `R-30.3` `TELEGRAPH_MELEE_ARC_HALF_DEG`: half the opening of an enemy melee sector. */
export const TELEGRAPH_MELEE_ARC_HALF_DEG = 70;
/** `R-30.3` `TELEGRAPH_AIM_WIDTH_M`: the width of a ranged enemy's aim line. */
export const TELEGRAPH_AIM_WIDTH_M = 0.6;
/** `R-30.3` `TELEGRAPH_RING_INNER_FRAC`: a ring's inner radius over its outer. */
export const TELEGRAPH_RING_INNER_FRAC = 0.72;
/** `R-30.3` `TELEGRAPH_TRANSITION_RADIUS_M`: the ring a boss phase transition draws. */
export const TELEGRAPH_TRANSITION_RADIUS_M = 8;
/** `R-30.4` `TELEGRAPH_FILL_ALPHA`. */
export const TELEGRAPH_FILL_ALPHA = 0.55;
/** `R-30.4` `TELEGRAPH_RIM_ALPHA`. */
export const TELEGRAPH_RIM_ALPHA = 0.95;

/** `R-30.4`: the severity of a telegraph; each has one colour token. */
export type TelegraphSeverity = "ordinary" | "heavy" | "unavoidable";

/** `R-30.4` colour tokens, sRGB hex, in the warning band (`09` §10.3). */
export const TELEGRAPH_COLOURS: Readonly<Record<TelegraphSeverity, number>> = {
  ordinary: 0xffb03a,
  heavy: 0xff4a2e,
  unavoidable: 0xff2d78,
};

/** `R-30.6` `TELL_TINT_MULT`: the colour multiplier of an attacker at the end of its wind-up. */
export const TELL_TINT_MULT: readonly [number, number, number] = [2.4, 0.5, 0.4];
/** `R-30.6` `TELL_EMISSIVE`: the emissive a rigged boss model glows at the end of its wind-up. */
export const TELL_EMISSIVE = 0xff4a2e;

/** Segments of a round decal and of a cone's arc; geometry detail, no rule. */
export const TELEGRAPH_SEGMENTS = 48;
/** Rim width in metres before the per-shape clamp; the rim's look, no rule. */
export const TELEGRAPH_RIM_WIDTH_M = 0.16;
