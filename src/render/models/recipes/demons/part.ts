/**
 * `render/models/recipes/demons/part` — authoring helpers that turn the `16` §12.3
 * tables (fractions of the collider's `W` and `H`) into metre-valued {@link ModelPart}s.
 *
 * Pure arithmetic, no three.js: the output is plain recipe data. A size or offset triple
 * is `(×W, ×H, ×W)` (`16` §12 "Units"). A size is the part's extent in its own frame,
 * before `rotationDeg`.
 */

import type { ModelPart, ModelShape, ModelVec3, PaletteToken } from "../../types";
import type { Dims } from "./dims";

/** Radial segments per shape: explicit, so the triangle count never depends on a builder default. */
const SEGMENTS: Partial<Record<ModelShape, number>> = {
  sphere: 10,
  cone: 8,
  cylinder: 8,
  capsule: 6,
  torus: 8,
};

const round = (n: number): number => Math.round(n * 1e4) / 1e4;

/**
 * A fraction of `H` written in the Z slot of a size. The Z slot scales by `W`, so a part
 * turned 90° about X, whose local Z becomes world height, divides by `W/H` here.
 */
export function ofH(d: Dims, fraction: number): number {
  return (fraction * d.h) / d.w;
}

/** One part from fractions of the collider extents. */
export function part(
  d: Dims,
  shape: ModelShape,
  size: ModelVec3,
  offset: ModelVec3,
  color: PaletteToken,
  rotationDeg?: ModelVec3,
): ModelPart {
  const segments = SEGMENTS[shape];
  return {
    shape,
    size: [round(size[0] * d.w), round(size[1] * d.h), round(size[2] * d.w)],
    offset: [round(offset[0] * d.w), round(offset[1] * d.h), round(offset[2] * d.w)],
    ...(rotationDeg === undefined ? {} : { rotationDeg }),
    color,
    ...(segments === undefined ? {} : { segments }),
  };
}

/**
 * A mirrored pair at `±x`. `outwardDeg` leans each part away from the centre line about Z
 * (a cone's tip points `+Y`, so the `+x` side turns by a negative angle).
 */
export function pair(
  d: Dims,
  shape: ModelShape,
  size: ModelVec3,
  offset: ModelVec3,
  color: PaletteToken,
  outwardDeg = 0,
): ModelPart[] {
  const left: ModelVec3 = [-offset[0], offset[1], offset[2]];
  return [
    part(d, shape, size, offset, color, outwardDeg === 0 ? undefined : [0, 0, -outwardDeg]),
    part(d, shape, size, left, color, outwardDeg === 0 ? undefined : [0, 0, outwardDeg]),
  ];
}

/** A pair of glowing eyes at `±x`, each with an `ink` pupil `0.05 W` ahead of it (`16` §12.3). */
export function eyes(
  d: Dims,
  size: ModelVec3,
  offset: ModelVec3,
  glow: PaletteToken = "demon_glow",
): ModelPart[] {
  const front: ModelVec3 = [offset[0], offset[1], offset[2] + 0.05];
  return withSegments(
    [
      ...pair(d, "sphere", size, offset, glow),
      ...pair(d, "sphere", [0.1, 0.07, 0.05], front, "ink"),
    ],
    EYE_SEGMENTS,
  );
}

/** Radial segments of an eye and its pupil: small parts need fewer to read round. */
const EYE_SEGMENTS = 8;

/**
 * Radial segments of a spike (a claw, a tine, a thorn): a four-sided cone, which reads as a
 * point at any distance and keeps a boss inside the enemy lane's triangle bound (`13` §7.2).
 */
export const SPIKE_SEGMENTS = 4;

/** `parts` with every curved primitive at `segments` radial segments. */
export function withSegments(parts: readonly ModelPart[], segments: number): ModelPart[] {
  return parts.map((p) => (p.segments === undefined ? p : { ...p, segments }));
}

/** A mirrored pair at `±x`, each turned by `rotationDeg` (the same turn on both sides). */
export function twin(
  d: Dims,
  shape: ModelShape,
  size: ModelVec3,
  offset: ModelVec3,
  color: PaletteToken,
  rotationDeg: ModelVec3,
): ModelPart[] {
  return [
    part(d, shape, size, offset, color, rotationDeg),
    part(d, shape, size, [-offset[0], offset[1], offset[2]], color, rotationDeg),
  ];
}

/** `parts` marked as detail: drawn on the full model, left out of the coarse one (`13` §7.5). */
export function detail(parts: readonly ModelPart[]): ModelPart[] {
  return parts.map((p) => ({ ...p, detail: true }));
}
