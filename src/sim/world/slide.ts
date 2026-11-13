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

/**
 * Whether the segment from `(fromX, fromZ)` to `(toX, toZ)`, spanning the vertical band
 * `[feetY, feetY + heightM]`, crosses a solid in `solids`: a true segment-vs-box test, so —
 * unlike a mover's sweep, which slides along the first face it reaches — a line that runs
 * diagonally through a box's interior is blocked. This is the segment query `07` §4/§5 give
 * the world module. Boxes are visited in the same ascending `SolidSet` order (`R-16.4`) under
 * the sweep's own visiting rules — a ramp's top is a slope, not a wall, and a box that does
 * not overlap the vertical band casts no shadow (`R-2.5`'s geometry, without its step
 * allowance: sight lines do not step over things). Arithmetic is `+ - * /` only and the query
 * allocates nothing (`R-16.6`).
 */
export function segmentBlocked(
  solids: SolidSet,
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  feetY: number,
  heightM: number,
): boolean {
  const boxes = solids.boxes;
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  for (let i = 0; i < boxes.length; i += 1) {
    const box = boxes[i]!;
    if (box.isRamp) continue;
    if (box.maxY <= feetY) continue;
    if (box.minY >= feetY + heightM) continue;
    // Clip the segment's parameter interval against the box footprint axis by axis; what
    // survives is the stretch of the segment inside every slab. A single touching point
    // (enter equals exit) grazes the box and stays clear, as a sight line should.
    let tEnter = 0;
    let tExit = 1;
    if (dx === 0) {
      if (fromX <= box.minX || fromX >= box.maxX) continue;
    } else {
      const reciprocal = 1 / dx;
      let tLow = (box.minX - fromX) * reciprocal;
      let tHigh = (box.maxX - fromX) * reciprocal;
      if (tLow > tHigh) {
        const swap = tLow;
        tLow = tHigh;
        tHigh = swap;
      }
      if (tLow > tEnter) tEnter = tLow;
      if (tHigh < tExit) tExit = tHigh;
      if (tEnter >= tExit) continue;
    }
    if (dz === 0) {
      if (fromZ <= box.minZ || fromZ >= box.maxZ) continue;
    } else {
      const reciprocal = 1 / dz;
      let tLow = (box.minZ - fromZ) * reciprocal;
      let tHigh = (box.maxZ - fromZ) * reciprocal;
      if (tLow > tHigh) {
        const swap = tLow;
        tLow = tHigh;
        tHigh = swap;
      }
      if (tLow > tEnter) tEnter = tLow;
      if (tHigh < tExit) tExit = tHigh;
      if (tEnter >= tExit) continue;
    }
    return true;
  }
  return false;
}
