/**
 * `core/math/unit-circle` — a table of unit directions at equal angles, built with `+ - * /` only
 * (`R-16.6`'s platform-safe set, `DECISIONS.md` D-529). `Math.sin` and `Math.cos` return different
 * bits on arm64 and x64, so a direction that feeds a position the physics engine resolves comes
 * from this table instead.
 *
 * The table starts at `(1, 0)` and rotates by one step with the cosine and sine of the step angle,
 * written as literals (the double nearest `cos(2π/1024)` and `sin(2π/1024)`), so the same
 * operations run on every platform and the table is identical everywhere. The rotation recurrence
 * drifts from the true circle by well under a millionth of a metre of radius at any index; no
 * rule depends on that drift, and the table is the single source.
 */

/** Directions in the table: one every 0.3515625 degrees. */
export const UNIT_CIRCLE_STEPS = 1024;

const STEP_COS = 0.9999811752826011;
const STEP_SIN = 0.006135884649154475;

const X = new Float64Array(UNIT_CIRCLE_STEPS);
const Z = new Float64Array(UNIT_CIRCLE_STEPS);
{
  let x = 1;
  let z = 0;
  for (let i = 0; i < UNIT_CIRCLE_STEPS; i += 1) {
    X[i] = x;
    Z[i] = z;
    const nx = x * STEP_COS - z * STEP_SIN;
    z = x * STEP_SIN + z * STEP_COS;
    x = nx;
  }
}

/** The x component of the direction at table index `i`, `0 <= i < UNIT_CIRCLE_STEPS`. */
export function unitCircleX(i: number): number {
  return X[i]!;
}

/** The z (second) component of the direction at table index `i`, `0 <= i < UNIT_CIRCLE_STEPS`. */
export function unitCircleZ(i: number): number {
  return Z[i]!;
}

/** The table index for a uniform draw `u` in `[0, 1)`. */
export function unitCircleIndex(u: number): number {
  const i = Math.floor(u * UNIT_CIRCLE_STEPS);
  return i < UNIT_CIRCLE_STEPS ? i : UNIT_CIRCLE_STEPS - 1;
}
