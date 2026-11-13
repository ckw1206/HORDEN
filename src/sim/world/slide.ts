/**
 * `sim/world/slide` — the shared per-entity XZ mover. A capsule sweeps along X, then Z,
 * against the region's solid set and lands inside the bounds inset by its radius, so any
 * mover (boss, enemy, or a future consumer) agrees on where a step may end.
 *
 * The mover keeps the free axis and kills the into-wall axis (`06` §4.4, `R-3.10`); a box
 * whose top sits within `MAX_STEP_HEIGHT_M` of the capsule bottom is stepped over, never
 * blocked (`R-2.5`); the inset clamp is the arena contract (`R-2.4`). Boxes are visited in
 * the `SolidSet`'s fixed ascending order, the arithmetic is `+ - * /` only, and the result
 * lands in a caller-owned `out`, so a call allocates nothing (`R-16.4`, `R-16.6`).
 */

import { MAX_STEP_HEIGHT_M } from "@/content/hazards";
import type { Bounds } from "./bounds";
import { sweepAxis, type SolidSet } from "./sweep";

/** A caller-owned XZ landing point. */
export interface SlideOut {
  x: number;
  z: number;
}

/** Movers walk the region floor: the capsule's feet sit at height `0`. */
const FEET_Y = 0;

/** Below this, a swept point has reached its target, m. */
const SLIDE_EPS_M = 1e-9;

function clamp(value: number, lo: number, hi: number): number {
  return value < lo ? lo : value > hi ? hi : value;
}

/**
 * Move a capsule of `radius` × `heightM` from `(fromX, fromZ)` toward `(toX, toZ)`:
 * sweep X, then Z, against `solids`, then clamp into `bounds` inset by `radius`. The
 * landing point is written to `out`, which is also returned.
 */
export function slideXZ(
  solids: SolidSet,
  bounds: Bounds,
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  radius: number,
  heightM: number,
  out: SlideOut,
): SlideOut {
  const sweptX = sweepAxis(
    solids,
    "x",
    fromX,
    fromZ,
    FEET_Y,
    toX - fromX,
    radius,
    heightM,
    MAX_STEP_HEIGHT_M,
  );
  const sweptZ = sweepAxis(
    solids,
    "z",
    fromZ,
    sweptX,
    FEET_Y,
    toZ - fromZ,
    radius,
    heightM,
    MAX_STEP_HEIGHT_M,
  );
  out.x = clamp(sweptX, bounds.minX + radius, bounds.maxX - radius);
  out.z = clamp(sweptZ, bounds.minZ + radius, bounds.maxZ - radius);
  return out;
}

/**
 * Whether a capsule standing at `(x, z)` is blocked from moving `probeM` along the unit
 * direction `(dirX, dirZ)`: the same X-then-Z sweep against that candidate point, without
 * the bounds clamp. A mover resting against a face and pushing into it is blocked; one
 * sliding along the face is not.
 */
export function probeBlocked(
  solids: SolidSet,
  x: number,
  z: number,
  dirX: number,
  dirZ: number,
  probeM: number,
  radius: number,
  heightM: number,
): boolean {
  const candidateX = x + dirX * probeM;
  const candidateZ = z + dirZ * probeM;
  const sweptX = sweepAxis(
    solids,
    "x",
    x,
    z,
    FEET_Y,
    candidateX - x,
    radius,
    heightM,
    MAX_STEP_HEIGHT_M,
  );
  const sweptZ = sweepAxis(
    solids,
    "z",
    z,
    sweptX,
    FEET_Y,
    candidateZ - z,
    radius,
    heightM,
    MAX_STEP_HEIGHT_M,
  );
  return (
    candidateX - sweptX > SLIDE_EPS_M ||
    sweptX - candidateX > SLIDE_EPS_M ||
    candidateZ - sweptZ > SLIDE_EPS_M ||
    sweptZ - candidateZ > SLIDE_EPS_M
  );
}
