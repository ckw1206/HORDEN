/**
 * `core/math` — vector/scalar math, clamps, capsule/AABB primitives
 * (10-modules.md §3.1). Pure helpers only; no gameplay.
 */

/** 2-component vector (`10` §3.1: `core/math` owns `Vec2`/`Vec3`). */
export interface Vec2 {
  x: number;
  y: number;
}

/** 3-component vector (`10` §3.1). */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/**
 * Normalization epsilon (R-18.18). A vector whose magnitude is below this
 * value normalizes to zero rather than producing NaN.
 */
export const EPS_NORM = 1e-6;

/** Clamp `value` into the inclusive range `[min, max]`. */
export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/** Move `current` toward `target` by at most `maxDelta`, never overshooting. */
export function moveTowards(current: number, target: number, maxDelta: number): number {
  const delta = target - current;
  if (delta > 0) return current + Math.min(delta, maxDelta);
  if (delta < 0) return current - Math.min(-delta, maxDelta);
  return target;
}

/** Normalize a `Vec2`; returns zero when magnitude is below `EPS_NORM` (R-18.18). */
export function normalize(v: Vec2): Vec2 {
  const magnitude = Math.sqrt(v.x * v.x + v.y * v.y); // R-16.6: sqrt, not hypot
  if (magnitude < EPS_NORM) return { x: 0, y: 0 };
  return { x: v.x / magnitude, y: v.y / magnitude };
}

const TWO_POW_32 = 4294967296;

/**
 * A hash of the integer `n` into `[0, 1)`. Pure and integer-only (`Math.imul`, shifts), so a
 * position drawn from it is the same on every engine; scattered props are placed by it from
 * both `content/maps` (their colliders) and `render` (their meshes).
 */
export function hash01(n: number): number {
  let h = Math.imul(n + 1, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / TWO_POW_32;
}

export {
  UNIT_CIRCLE_STEPS,
  atan2Of,
  sinCosOf,
  unitCircleIndex,
  unitCircleX,
  unitCircleZ,
} from "./unit-circle";
export type { SinCos } from "./unit-circle";
export { TERRAIN_STEP_M, decodeTerrain, sampleTerrain, sampleTerrainInto } from "./terrain";
export type { TerrainDef, TerrainGrid } from "./terrain";
