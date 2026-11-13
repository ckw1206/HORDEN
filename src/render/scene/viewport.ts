/**
 * `render/scene/viewport` — the drawing-buffer maths for a canvas that fills its host
 * (`13` §9.2 resolution scale, `09` §12.4). L4, headless.
 */

import { PRES_MAX_DPR, RESOLUTION_SCALE } from "./scene-config";

/** The drawing buffer for one host size, and the camera aspect that matches it. */
export interface DrawingBufferSize {
  /** Drawing-buffer width, whole device pixels, ≥ 1. */
  width: number;
  /** Drawing-buffer height, whole device pixels, ≥ 1. */
  height: number;
  /** `width / height`. */
  aspect: number;
}

/** A positive finite number, or `fallback`. */
function positiveOr(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * The drawing buffer for a host of `cssWidth × cssHeight` CSS pixels at `devicePixelRatio`,
 * scaled by `resolutionScale`. The ratio is capped at `PRES_MAX_DPR` (`09` §10.10). Sizes
 * round to whole pixels and never reach zero, so a collapsed host (a hidden tab, a
 * zero-height layout pass) cannot produce a degenerate projection. Writes into `out` when
 * given, so a resize allocates nothing.
 */
export function computeDrawingBuffer(
  cssWidth: number,
  cssHeight: number,
  devicePixelRatio: number,
  resolutionScale: number = RESOLUTION_SCALE,
  out: DrawingBufferSize = { width: 1, height: 1, aspect: 1 },
): DrawingBufferSize {
  const scale =
    Math.min(positiveOr(devicePixelRatio, 1), PRES_MAX_DPR) * positiveOr(resolutionScale, 1);
  out.width = Math.max(1, Math.round(positiveOr(cssWidth, 1) * scale));
  out.height = Math.max(1, Math.round(positiveOr(cssHeight, 1) * scale));
  out.aspect = out.width / out.height;
  return out;
}
