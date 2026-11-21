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

/** Table steps in a quarter turn, and the exact sine and cosine at each quarter turn. */
const QUARTER = UNIT_CIRCLE_STEPS / 4;
const AXIS_SIN = [0, 1, 0, -1];
const AXIS_COS = [1, 0, -1, 0];

/** The sine and cosine of an angle, written by {@link sinCosOf}. */
export interface SinCos {
  sin: number;
  cos: number;
}

/**
 * Sine and cosine of `radians` by cubic Hermite interpolation between the table's entries, which
 * give the value and, as the other function, the derivative at each node. Basic operations and
 * `Math.floor` only, so the result is the same bits on every platform (`R-16.6`'s platform-safe
 * set, `DECISIONS.md` D-530). The interpolation error is below a billionth. An angle that lands
 * exactly on a quarter turn gives the exact axis (`cos π = -1`, not the table node's drift of
 * about 1e-14), so a direction along an axis reaches a face it is aimed at exactly (D-581).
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
  if (f === 0 && k0 % QUARTER === 0) {
    out.sin = AXIS_SIN[k0 / QUARTER]!;
    out.cos = AXIS_COS[k0 / QUARTER]!;
    return out;
  }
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

/** The fdlibm atan coefficients (atanhi, atanlo, aT), as the nearest doubles. */
const ATAN_HI = [0.4636476090008061, 0.7853981633974483, 0.982793723247329, 1.5707963267948966];
const ATAN_LO = [
  2.2698777452961687e-17, 3.061616997868383e-17, 1.3903311031230998e-17, 6.123233995736766e-17,
];
const AT0 = 0.3333333333333293;
const AT1 = -0.19999999999876483;
const AT2 = 0.14285714272503466;
const AT3 = -0.11111110405462356;
const AT4 = 0.09090887133436507;
const AT5 = -0.0769187620504483;
const AT6 = 0.06661073137387531;
const AT7 = -0.058335701337905735;
const AT8 = 0.049768779946159324;
const AT9 = -0.036531572744216916;
const AT10 = 0.016285820115365782;
const PI = 3.141592653589793;
const PI_LO = 1.2246467991473532e-16;
const PI_HALF = 1.5707963267948966;

/** `atan(a)` for a finite `a >= 0`: the fdlibm reduction and polynomial, basic operations only. */
function atanNonNegative(a: number): number {
  if (a >= 7.378697629483821e19) return ATAN_HI[3]! + ATAN_LO[3]!; // 2^66
  let x = a;
  let id = -1;
  if (a < 0.4375) {
    if (a < 7.450580596923828e-9) return a; // 2^-27
  } else if (a < 1.1875) {
    if (a < 0.6875) {
      id = 0;
      x = (2 * a - 1) / (2 + a);
    } else {
      id = 1;
      x = (a - 1) / (a + 1);
    }
  } else if (a < 2.4375) {
    id = 2;
    x = (a - 1.5) / (1 + 1.5 * a);
  } else {
    id = 3;
    x = -1 / a;
  }
  const z = x * x;
  const w = z * z;
  const s1 = z * (AT0 + w * (AT2 + w * (AT4 + w * (AT6 + w * (AT8 + w * AT10)))));
  const s2 = w * (AT1 + w * (AT3 + w * (AT5 + w * (AT7 + w * AT9))));
  if (id < 0) return x - x * (s1 + s2);
  return ATAN_HI[id]! - (x * (s1 + s2) - ATAN_LO[id]! - x);
}

/**
 * `atan2(y, x)` for finite `y` and `x`, in `[-π, π]`, by fdlibm's argument reduction and
 * polynomial written in basic operations and comparisons only, so the result is the same bits on
 * every platform (`R-16.6`'s platform-safe set, `DECISIONS.md` D-581). Within an ulp or two of
 * `Math.atan2`, which returns different bits on arm64 and x64.
 */
export function atan2Of(y: number, x: number): number {
  if (y === 0) {
    if (x > 0 || (x === 0 && 1 / x > 0)) return y;
    return 1 / y < 0 ? -PI : PI;
  }
  if (x === 0) return y > 0 ? PI_HALF : -PI_HALF;
  const ay = y < 0 ? -y : y;
  const ax = x < 0 ? -x : x;
  const z = atanNonNegative(ay / ax);
  if (x > 0) return y > 0 ? z : -z;
  const r = PI - (z - PI_LO);
  return y > 0 ? r : -r;
}
