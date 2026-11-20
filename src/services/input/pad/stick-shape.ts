/**
 * `services/input/pad/stick-shape` — the stick maths of R-33.3: a radial deadzone and a
 * response curve. `sqrt` and multiplication only (no `sin`, `cos`, `atan2` or `pow`), so
 * the result is identical on every engine.
 */

import { INPUT_DEADZONE, PAD_STICK_OUTER } from "../constants";

/** The shaped magnitude `c` of a stick at raw magnitude `m`: 0 inside the deadzone `dz`, 1 at the outer edge. */
export function stickResponse(m: number, dz: number, curve: number): number {
  const raw = (m - dz) / (PAD_STICK_OUTER - dz);
  const s = raw <= 0 ? 0 : raw >= 1 ? 1 : raw;
  return (1 - curve) * s + curve * s * s;
}

/** The result of shaping one stick: its unit direction and shaped magnitude. */
export interface ShapedStick {
  dirX: number;
  dirY: number;
  /** `c` of R-33.3, 0 to 1; 0 means the stick is at rest. */
  c: number;
}

/** Shape the stick `(x, y)` (raw axes) into `out`. */
export function shapeStick(
  x: number,
  y: number,
  dz: number,
  curve: number,
  out: ShapedStick,
): void {
  const m = Math.sqrt(x * x + y * y);
  const c = m === 0 ? 0 : stickResponse(m, dz, curve);
  out.c = c;
  out.dirX = c === 0 ? 0 : x / m;
  out.dirY = c === 0 ? 0 : y / m;
}

/**
 * The `move` magnitude for a shaped magnitude `c`: never a nonzero vector shorter than
 * `INPUT_DEADZONE` (R-14.6), never longer than 1 (R-3.3).
 */
export function moveMagnitude(c: number): number {
  return c === 0 ? 0 : INPUT_DEADZONE + (1 - INPUT_DEADZONE) * c;
}
