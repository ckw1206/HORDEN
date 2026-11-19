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

/** The full turn in radians, as a literal (`2 * Math.PI` written out so no platform function is involved). */
const TWO_PI = 6.283185307179586;
const STEP_RAD = TWO_PI / UNIT_CIRCLE_STEPS;

/** The sine and cosine of an angle, written by {@link sinCosOf}. */
export interface SinCos {
  sin: number;
  cos: number;
}

/**
 * Sine and cosine of `radians` by cubic Hermite interpolation between the table's entries, which
 * give the value and, as the other function, the derivative at each node. Basic operations and
 * `Math.floor` only, so the result is the same bits on every platform (`R-16.6`'s platform-safe
 * set, `DECISIONS.md` D-530). The interpolation error is below a billionth.
 *
 * An angle that feeds a direction the physics engine resolves (a player's aim yaw turned into a
 * movement or dash direction) comes from here, not from `Math.sin` and `Math.cos`.
 */
export function sinCosOf(radians: number, out: SinCos): SinCos {
  const t = radians / STEP_RAD;
  const whole = Math.floor(t);
  const f = t - whole;
  const wrapped = whole - Math.floor(whole / UNIT_CIRCLE_STEPS) * UNIT_CIRCLE_STEPS;
  const k0 = wrapped;
  const k1 = k0 + 1 === UNIT_CIRCLE_STEPS ? 0 : k0 + 1;
  const f2 = f * f;
  const f3 = f2 * f;
  const h00 = 2 * f3 - 3 * f2 + 1;
  const h10 = (f3 - 2 * f2 + f) * STEP_RAD;
  const h01 = -2 * f3 + 3 * f2;
  const h11 = (f3 - f2) * STEP_RAD;
  // sin: value Z, derivative X (= cos). cos: value X, derivative -Z (= -sin).
  out.sin = h00 * Z[k0]! + h10 * X[k0]! + h01 * Z[k1]! + h11 * X[k1]!;
  out.cos = h00 * X[k0]! - h10 * Z[k0]! + h01 * X[k1]! - h11 * Z[k1]!;
  return out;
}
