/**
 * `render/models/recipes/familiars/scale` — the familiar collider the part tables scale from (`16` §12.2).
 *
 * The three familiars share the player capsule of `R-2.7` (`PLAYER_CAPSULE_RADIUS_M`,
 * `PLAYER_CAPSULE_HEIGHT_M`). A recipe states its parts as fractions of `W` (the
 * capsule's width) and `H` (its height), and {@link part} turns them into metres. A test
 * reads the rulebook row and fails if these two numbers drift from it.
 */

import type { ModelPart, ModelShape, ModelVec3, PaletteToken } from "../../types";

/** The capsule radius, `R-2.7` `PLAYER_CAPSULE_RADIUS_M`, in metres. */
export const FAMILIAR_CAPSULE_RADIUS_M = 0.4;
/** The capsule height, `R-2.7` `PLAYER_CAPSULE_HEIGHT_M`, in metres. */
export const FAMILIAR_CAPSULE_HEIGHT_M = 1.7;

const W = 2 * FAMILIAR_CAPSULE_RADIUS_M;
const H = FAMILIAR_CAPSULE_HEIGHT_M;

/** The collider extents the familiar rigs are authored against (`23` §5). */
export const FAMILIAR_DIMS = { w: W, h: H } as const;

/** How far a familiar's upper body stands above the ground to make room for its legs, `×H` (`R-27.6`'s foot rule keeps the feet on it). */
export const FAMILIAR_LIFT = 0.06;

/** Radial segments for a familiar part: smooth silhouettes, far below the player class budget. */
export const FAMILIAR_SEGMENTS = 12;

/** Builds one part from `(×W, ×H, ×W)` size and offset fractions. */
export function part(
  shape: ModelShape,
  size: ModelVec3,
  offset: ModelVec3,
  color: PaletteToken,
  rotationDeg?: ModelVec3,
): ModelPart {
  const scaled = {
    shape,
    size: [size[0] * W, size[1] * H, size[2] * W] as const,
    offset: [offset[0] * W, offset[1] * H, offset[2] * W] as const,
    color,
    segments: FAMILIAR_SEGMENTS,
  };
  return rotationDeg === undefined ? scaled : { ...scaled, rotationDeg };
}

/** The part at `+x` and its mirror image at `-x`. */
export function mirrored(
  shape: ModelShape,
  size: ModelVec3,
  offset: ModelVec3,
  color: PaletteToken,
  rotationDeg?: ModelVec3,
): readonly ModelPart[] {
  const mirroredRotation: ModelVec3 | undefined =
    rotationDeg === undefined ? undefined : [rotationDeg[0], -rotationDeg[1], -rotationDeg[2]];
  return [
    part(shape, size, offset, color, rotationDeg),
    part(shape, size, [-offset[0], offset[1], offset[2]], color, mirroredRotation),
  ];
}
