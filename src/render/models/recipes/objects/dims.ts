/**
 * `render/models/recipes/objects/dims` — the collider sizes the object recipes scale from (`16` §12.4).
 *
 * Projectiles scale from the diameter of the `R-2.7` probe (`PROJECTILE_PROBE_RADIUS_M`)
 * and pickups from the diameter of the `R-9.2` orb (`ORB_RADIUS_M`). A test reads both
 * constants from the sim and fails if these drift from them. The portal's two sizes are
 * the `16` §5.1 tunables `OBJ_PORTAL_RADIUS_M` and `OBJ_PORTAL_HEIGHT_M`, which no
 * rulebook row owns.
 */

import type { ModelPart, ModelShape, ModelVec3, PaletteToken } from "../../types";
import type { UnlanedRecipe } from "./unlaned";

/** The probe diameter `d` of a projectile, twice `R-2.7`'s `PROJECTILE_PROBE_RADIUS_M`, in metres. */
export const PROJECTILE_DIAMETER_M = 0.3;
/** The diameter `d` of a pickup, twice `R-9.2`'s `ORB_RADIUS_M`, in metres. */
export const PICKUP_DIAMETER_M = 0.3;

/** Radial segments for a projectile or pickup part: the pickups' triangle row is the tightest class. */
export const SMALL_SEGMENTS = 8;

/** Builds a part from sizes and offsets given as multiples of `unit` metres. */
export function scaledPart(
  unit: number,
  shape: ModelShape,
  size: ModelVec3,
  offset: ModelVec3,
  color: PaletteToken,
  rotationDeg?: ModelVec3,
  segments: number = SMALL_SEGMENTS,
): ModelPart {
  const base = {
    shape,
    size: [size[0] * unit, size[1] * unit, size[2] * unit] as const,
    offset: [offset[0] * unit, offset[1] * unit, offset[2] * unit] as const,
    color,
    segments,
  };
  return rotationDeg === undefined ? base : { ...base, rotationDeg };
}

/** The animation multipliers of a model that does not walk (`09` §10.10): only the bob remains. */
export function bobOnly(bobHz: number): UnlanedRecipe["anim"] {
  return { bobHz, squash: 0, cyclesPerM: 0, lean: 0, waddle: 0 };
}
