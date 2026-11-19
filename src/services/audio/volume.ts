/**
 * `services/audio/volume` — slider position to gain, in decibels (`R-31.2`). L3.
 *
 * A slider is a loudness dial, so equal steps are equal decibels, not equal amplitudes: the
 * top of the slider is 0 dB and the bottom is `AUDIO_RANGE_DB` below it. A position at or
 * below `AUDIO_SLIDER_FLOOR` is silence, and a non-finite one is too.
 */

import { AUDIO_RANGE_DB, AUDIO_SLIDER_FLOOR } from "./constants";

/** The linear gain of a slider position in `[0, 1]`; the position is clamped first. */
export function sliderToGain(position: number): number {
  if (!Number.isFinite(position) || position <= AUDIO_SLIDER_FLOOR) return 0;
  const p = Math.min(1, position);
  return Math.pow(10, (-(1 - p) * AUDIO_RANGE_DB) / 20);
}

/** Clamp a stored slider position to `[0, 1]`; a non-finite value is `fallback`. */
export function clampSlider(position: number, fallback: number): number {
  if (!Number.isFinite(position)) return fallback;
  return Math.min(1, Math.max(0, position));
}
