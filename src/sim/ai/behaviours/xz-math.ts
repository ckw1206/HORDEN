/**
 * `sim/ai/behaviours/xz-math` — the XZ-plane vector helpers the behaviour
 * modules share (L2).
 *
 * **Why not `core/math`.** `core/math`'s `normalize` is `Vec2`-only and computes
 * magnitude with `Math.hypot`, which is not on `R-16.6`'s permitted list
 * (`.eslintrc.cjs` enforces that allow-list across `src/sim`). The behaviour
 * modules need a `Vec3` XZ normalize built from the permitted `Math.sqrt` alone,
 * so the helper lives here rather than widening `core` for one consumer
 * (`AGENTS.md` §1: the owner is not widened to satisfy a consumer).
 *
 * **Not under `internal/`.** It was, and `tests/architecture/layers.test.ts`'s
 * `IR-7/IA-2` rejected it — that rule forbids *any* import terminating in an
 * `internal/` subtree, with no exemption for a sibling in the same parent. Since
 * the three behaviour modules must import these helpers, the helper is an
 * ordinary sibling module instead. It stays out of the barrel's public surface
 * (it is not re-exported from `index.ts`), so it remains an implementation detail
 * of this module without tripping the rule.
 *
 * Determinism (`R-16.6`, `R-18.18`): only `+`, `-`, `*`, `/`, comparisons and
 * `Math.sqrt` are used, so two runs of one seed produce bit-identical results. A
 * vector below {@link BEHAVIOUR_EPS_NORM} normalizes to zero rather than NaN.
 */

import type { Vec3 } from "@/core/math";

/**
 * The normalization epsilon for behaviour math. Fixed at the rulebook's
 * `EPS_NORM` magnitude (`R-18.18`) so a degenerate direction collapses to zero
 * rather than producing NaN.
 */
export const BEHAVIOUR_EPS_NORM = 1e-6;

/**
 * **Hot-path discipline (`AGENTS.md` §4).** A behaviour's `think` runs on the
 * fixed-timestep path, so it must not allocate. Every helper below therefore
 * comes in two forms:
 *
 *  - a **pure** form (`sub`, `scale`, …) returning a fresh `Vec3` — correct and
 *    convenient, and legal off the hot path (tests, fixtures, init); and
 *  - an **`out` form** (`subInto`, `scaleInto`, …) writing into a **caller-owned
 *    scratch vector** and returning it, following `sim/ai/steering.ts`'s
 *    established pattern.
 *
 * The behaviour modules use the `out` forms with scratch vectors they own, so a
 * `think` allocates nothing. The pure forms remain because they express the
 * `Vec3` arithmetic directly and are used by callers that are not hot.
 */

/** A zero vector, freshly allocated (callers mutate their own copy if needed). */
export function zero(): Vec3 {
  return { x: 0, y: 0, z: 0 };
}

/** Set `out` to the origin, in place. */
export function zeroInto(out: Vec3): Vec3 {
  out.x = 0;
  out.y = 0;
  out.z = 0;
  return out;
}

/** `a - b`. */
export function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

/** `out = a - b`, in place. */
export function subInto(a: Vec3, b: Vec3, out: Vec3): Vec3 {
  out.x = a.x - b.x;
  out.y = a.y - b.y;
  out.z = a.z - b.z;
  return out;
}

/** `a + b`. */
export function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

/** `out = a + b`, in place. */
export function addInto(a: Vec3, b: Vec3, out: Vec3): Vec3 {
  out.x = a.x + b.x;
  out.y = a.y + b.y;
  out.z = a.z + b.z;
  return out;
}

/** `a * s`. */
export function scale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

/** `out = a * s`, in place. */
export function scaleInto(a: Vec3, s: number, out: Vec3): Vec3 {
  out.x = a.x * s;
  out.y = a.y * s;
  out.z = a.z * s;
  return out;
}

/** The squared XZ magnitude — avoids a `sqrt` when only a comparison is needed. */
export function lengthSqXZ(v: Vec3): number {
  return v.x * v.x + v.z * v.z;
}

/** The XZ magnitude, via the permitted `Math.sqrt` (`R-16.6`). */
export function lengthXZ(v: Vec3): number {
  return Math.sqrt(lengthSqXZ(v));
}

/**
 * Normalize a vector's XZ component into `out`, leaving `y` at 0. Writes zeros
 * when the XZ magnitude is below {@link BEHAVIOUR_EPS_NORM} (`R-18.18`), so a
 * coincident pair of positions never yields NaN. Allocates nothing.
 */
export function normalizeXZInto(v: Vec3, out: Vec3): Vec3 {
  const length = lengthXZ(v);
  if (length < BEHAVIOUR_EPS_NORM) return zeroInto(out);
  out.x = v.x / length;
  out.y = 0;
  out.z = v.z / length;
  return out;
}

/**
 * Normalize a vector's XZ component, leaving `y` at 0. Returns a zero vector
 * when the XZ magnitude is below {@link BEHAVIOUR_EPS_NORM} (`R-18.18`), so a
 * coincident pair of positions never yields NaN.
 */
export function normalizeXZ(v: Vec3): Vec3 {
  return normalizeXZInto(v, { x: 0, y: 0, z: 0 });
}

/**
 * The unit XZ direction from `from` toward `to`, written into `out`, or zeros if
 * coincident. Uses no scratch of its own beyond `out`, so it allocates nothing.
 */
export function directionXZInto(from: Vec3, to: Vec3, out: Vec3): Vec3 {
  out.x = to.x - from.x;
  out.y = to.y - from.y;
  out.z = to.z - from.z;
  return normalizeXZInto(out, out);
}

/** The unit XZ direction from `from` toward `to`, or zero if coincident. */
export function directionXZ(from: Vec3, to: Vec3): Vec3 {
  return normalizeXZ(sub(to, from));
}

/** The XZ distance between two points. */
export function distanceXZ(a: Vec3, b: Vec3): number {
  return lengthXZ(sub(a, b));
}

/** The XZ distance between two points from raw coordinates — allocates nothing. */
export function distanceXZDirect(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx;
  const dz = az - bz;
  return Math.sqrt(dx * dx + dz * dz);
}
