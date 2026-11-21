/**
 * `sim/world/sweep` — the player's static collision queries (`R-2.9` amendment,
 * `R-2.13`, `R-3.10`, `07` §3.2, §4.2).
 *
 * The solid set is the region's platforms and obstacles as boxes, built once per region.
 * A box blocks horizontal motion by a **continuous sweep**: the displacement on one axis is
 * clipped at the first expanded face it reaches (the capsule radius is added to the box), so a
 * displacement larger than a box's thickness cannot pass through it. A box whose top is at
 * most `stepM` above the capsule bottom does not block (auto-step, `R-2.5`), and its top is a
 * support surface (`R-2.13`). Ramps are not swept: they have a sloped top, so they only gate
 * motion when the slope at the target is higher than a step ({@link rampBlocks}).
 *
 * Arithmetic is `+ - * /` and comparisons only (`R-16.6`); boxes are visited in ascending
 * index order (`R-2.11`). Queries allocate nothing.
 */

import type { ElevationVolume } from "./ground";

/**
 * One axis-aligned box and whether its top is a slope (`R-2.5`). A ramp carries the axis it
 * rises along and the direction (`+1` toward the max face, `-1` toward the min face).
 */
export interface SolidBox extends ElevationVolume {
  readonly riseAlongX: boolean;
  readonly riseSign: 1 | -1;
}

/** The region's static solids, platforms first, then obstacles. */
export interface SolidSet {
  readonly floorY: number;
  readonly boxes: readonly SolidBox[];
}

/** The horizontal axis a sweep moves along. */
export type SweepAxis = "x" | "z";

interface AabbLike {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** Build the solid set (region load, not per tick). */
export function buildSolidSet(
  floorY: number,
  platforms: readonly { readonly aabb: AabbLike; readonly isRamp: boolean }[],
  obstacles: readonly { readonly aabb: AabbLike }[],
): SolidSet {
  const boxes: SolidBox[] = [];
  for (let i = 0; i < platforms.length; i += 1) {
    const p = platforms[i]!;
    const dir = p.isRamp ? riseOf(p.aabb, platforms) : RISE_X_POSITIVE;
    boxes.push({ ...p.aabb, isRamp: p.isRamp, riseAlongX: dir.alongX, riseSign: dir.sign });
  }
  for (let i = 0; i < obstacles.length; i += 1) {
    boxes.push({ ...obstacles[i]!.aabb, isRamp: false, riseAlongX: true, riseSign: 1 });
  }
  return { floorY, boxes };
}

interface Rise {
  readonly alongX: boolean;
  readonly sign: 1 | -1;
}

const RISE_X_POSITIVE: Rise = { alongX: true, sign: 1 };
const RISE_X_NEGATIVE: Rise = { alongX: true, sign: -1 };
const RISE_Z_POSITIVE: Rise = { alongX: false, sign: 1 };
const RISE_Z_NEGATIVE: Rise = { alongX: false, sign: -1 };

/** Slack for faces that are authored to touch, m. */
const SEAM_M = 1e-6;

/**
 * The direction a ramp rises: toward the face where it meets a flat platform whose top is the
 * ramp's top (`07` §4.4 connects a platform to the ground by a ramp). A ramp that meets none
 * rises along its longer axis toward the max face, as `sampleGroundHeight` reads it.
 */
function riseOf(
  ramp: AabbLike,
  platforms: readonly { readonly aabb: AabbLike; readonly isRamp: boolean }[],
): Rise {
  for (let i = 0; i < platforms.length; i += 1) {
    const other = platforms[i]!;
    if (other.isRamp) continue;
    const a = other.aabb;
    if (Math.abs(a.maxY - ramp.maxY) > SEAM_M) continue;
    const overlapsX = a.maxX > ramp.minX + SEAM_M && a.minX < ramp.maxX - SEAM_M;
    const overlapsZ = a.maxZ > ramp.minZ + SEAM_M && a.minZ < ramp.maxZ - SEAM_M;
    if (!overlapsX && !overlapsZ) continue;
    const spansX = a.minX <= ramp.minX + SEAM_M && a.maxX >= ramp.maxX - SEAM_M;
    const spansZ = a.minZ <= ramp.minZ + SEAM_M && a.maxZ >= ramp.maxZ - SEAM_M;
    if (spansX && a.minZ >= ramp.minZ - SEAM_M && a.minZ <= ramp.maxZ + SEAM_M)
      return RISE_Z_POSITIVE;
    if (spansX && a.maxZ >= ramp.minZ - SEAM_M && a.maxZ <= ramp.maxZ + SEAM_M)
      return RISE_Z_NEGATIVE;
    if (spansZ && a.minX >= ramp.minX - SEAM_M && a.minX <= ramp.maxX + SEAM_M)
      return RISE_X_POSITIVE;
    if (spansZ && a.maxX >= ramp.minX - SEAM_M && a.maxX <= ramp.maxX + SEAM_M)
      return RISE_X_NEGATIVE;
  }
  const alongX = ramp.maxX - ramp.minX >= ramp.maxZ - ramp.minZ;
  return alongX ? RISE_X_POSITIVE : RISE_Z_POSITIVE;
}

/** A ramp's top at `(x, z)`: linear along its rise axis, clamped to its footprint. */
function rampTop(box: SolidBox, x: number, z: number): number {
  const min = box.riseAlongX ? box.minX : box.minZ;
  const span = box.riseAlongX ? box.maxX - box.minX : box.maxZ - box.minZ;
  if (!(span > 0)) return box.minY;
  const raw = ((box.riseAlongX ? x : z) - min) / span;
  const t0 = raw < 0 ? 0 : raw > 1 ? 1 : raw;
  const t = box.riseSign > 0 ? t0 : 1 - t0;
  return box.minY + t * (box.maxY - box.minY);
}

/**
 * Sweep one axis. Returns the coordinate on `axis` the capsule reaches moving `delta` from
 * `start` (the other horizontal coordinate is `other`), clipped at the first blocking face.
 * A box the capsule already overlaps on this axis is ignored, so resting against a face never
 * jams. `R-3.10`: the caller removes the velocity into the surface when the result differs
 * from `start + delta`.
 */
export function sweepAxis(
  set: SolidSet,
  axis: SweepAxis,
  start: number,
  other: number,
  feetY: number,
  delta: number,
  radius: number,
  heightM: number,
  stepM: number,
): number {
  let result = start + delta;
  if (delta === 0) return result;
  const boxes = set.boxes;
  for (let i = 0; i < boxes.length; i += 1) {
    result = clipByBox(boxes[i]!, axis, start, other, feetY, delta, radius, heightM, stepM, result);
  }
  return result;
}

/**
 * One box's clip of a sweep in progress: `result` (the coordinate reached so far) pulled back to
 * the box's expanded face when the box blocks, else returned unchanged. {@link sweepAxis} folds
 * this over every box; a caller that already knows which boxes can matter folds it over those
 * (the result is the minimum or maximum over boxes, so the order does not change it).
 */
export function clipByBox(
  box: SolidBox,
  axis: SweepAxis,
  start: number,
  other: number,
  feetY: number,
  delta: number,
  radius: number,
  heightM: number,
  stepM: number,
  result: number,
): number {
  if (box.isRamp) return result;
  if (box.maxY - feetY <= stepM) return result;
  if (feetY + heightM <= box.minY) return result;
  const lo = (axis === "x" ? box.minX : box.minZ) - radius;
  const hi = (axis === "x" ? box.maxX : box.maxZ) + radius;
  const otherLo = (axis === "x" ? box.minZ : box.minX) - radius;
  const otherHi = (axis === "x" ? box.maxZ : box.maxX) + radius;
  if (!(other > otherLo && other < otherHi)) return result;
  if (delta > 0) {
    if (start <= lo && result > lo) return lo;
  } else if (start >= hi && result < hi) {
    return hi;
  }
  return result;
}

/**
 * Whether a capsule standing at `(x, z)` with its bottom at `feetY` overlaps a solid box, by
 * {@link clipByBox}'s own conditions: a non-ramp box whose top is more than `stepM` above the feet
 * and whose bottom is below the capsule's top, with its footprint grown by `radius` (open
 * bounds, so a capsule resting against a face does not overlap it). Boxes are visited in
 * ascending index order (`R-2.11`); the blink's destination search reads it (`R-21.3`).
 */
export function capsuleOverlapsSolid(
  set: SolidSet,
  x: number,
  z: number,
  feetY: number,
  radius: number,
  heightM: number,
  stepM: number,
): boolean {
  const boxes = set.boxes;
  for (let i = 0; i < boxes.length; i += 1) {
    const box = boxes[i]!;
    if (box.isRamp) continue;
    if (box.maxY - feetY <= stepM) continue;
    if (feetY + heightM <= box.minY) continue;
    if (
      x > box.minX - radius &&
      x < box.maxX + radius &&
      z > box.minZ - radius &&
      z < box.maxZ + radius
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Whether a ramp's slope at `(x, z)` rises more than `stepM` above the capsule bottom, so the
 * ramp's side blocks the move to that point.
 */
export function rampBlocks(
  set: SolidSet,
  x: number,
  z: number,
  feetY: number,
  radius: number,
  stepM: number,
): boolean {
  const boxes = set.boxes;
  for (let i = 0; i < boxes.length; i += 1) {
    const box = boxes[i]!;
    if (!box.isRamp) continue;
    if (!covers(box, x, z, radius)) continue;
    if (rampTop(box, x, z) - feetY > stepM) return true;
  }
  return false;
}

/**
 * The highest support surface top at `(x, z)` that is at most `maxTop` (`R-2.5`, `R-2.13`):
 * the floor, a ramp slope, or the top face of any box whose expanded footprint covers the point.
 */
export function sampleSupportHeight(
  set: SolidSet,
  x: number,
  z: number,
  radius: number,
  maxTop: number,
): number {
  let best = set.floorY;
  const boxes = set.boxes;
  for (let i = 0; i < boxes.length; i += 1) {
    const box = boxes[i]!;
    if (!covers(box, x, z, radius)) continue;
    const top = box.isRamp ? rampTop(box, x, z) : box.maxY;
    if (top <= maxTop && top > best) best = top;
  }
  return best;
}

function covers(box: SolidBox, x: number, z: number, radius: number): boolean {
  return (
    x >= box.minX - radius &&
    x <= box.maxX + radius &&
    z >= box.minZ - radius &&
    z <= box.maxZ + radius
  );
}
