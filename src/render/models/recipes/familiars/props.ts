/**
 * `render/models/recipes/familiars/props` — the held prop of each class (`09` §15.5,
 * `16` §12.2): a bow for the Archer, a staff for the Mage and an axe for the Warrior, each
 * drawn from primitives at the creature's hand anchor. The prop parts merge into the
 * creature's single geometry, so a prop adds triangles and no draw call.
 *
 * An anchor is the prop's grip point, as `(×W, ×H, ×W)` fractions from the pivot like every
 * familiar part (`scale`). The Warrior's axe is the default weapon type (`R-23.3`); the
 * greatsword prop arrives with the equipped weapon type in branch B4.
 */

import type { ModelPart, ModelVec3, PaletteToken } from "../../types";
import { part } from "./scale";

/** The tokens a prop may use: wood, metal and the staff's flame. */
export const PROP_TOKENS: readonly PaletteToken[] = ["bark", "stone", "fire"];

/** Whether a part belongs to a held prop rather than the creature's body. */
export function isPropPart(p: ModelPart): boolean {
  return PROP_TOKENS.includes(p.color);
}

/** `16` §12.2 — each creature's hand anchor, the prop's grip point. */
export const HAND_ANCHORS = {
  aquafin: [0.62, 0.34, 0.3],
  emberling: [0.6, 0.32, 0.3],
  thornback: [0.66, 0.34, 0.35],
} as const satisfies Record<string, ModelVec3>;

/** `part` with its offset taken from `anchor` plus `(dx, dy, dz)`. */
function at(
  anchor: ModelVec3,
  shape: Parameters<typeof part>[0],
  size: ModelVec3,
  d: ModelVec3,
  color: PaletteToken,
  rotationDeg?: ModelVec3,
): ModelPart {
  return part(
    shape,
    size,
    [anchor[0] + d[0], anchor[1] + d[1], anchor[2] + d[2]],
    color,
    rotationDeg,
  );
}

/** A short bow held upright: a grip, two bent limbs and a string. */
export function bowParts(anchor: ModelVec3): readonly ModelPart[] {
  return [
    at(anchor, "cylinder", [0.05, 0.16, 0.05], [0, 0, 0], "bark"),
    at(anchor, "cylinder", [0.04, 0.3, 0.04], [0, 0.2, 0.03], "bark", [-18, 0, 0]),
    at(anchor, "cylinder", [0.04, 0.3, 0.04], [0, -0.2, 0.03], "bark", [18, 0, 0]),
    at(anchor, "cylinder", [0.012, 0.62, 0.012], [0, 0, -0.08], "stone"),
  ];
}

/** A staff held upright with a flame at its head. */
export function staffParts(anchor: ModelVec3): readonly ModelPart[] {
  return [
    at(anchor, "cylinder", [0.05, 0.78, 0.05], [0, 0.18, 0], "bark"),
    at(anchor, "octahedron", [0.2, 0.16, 0.2], [0, 0.62, 0], "stone"),
    at(anchor, "sphere", [0.16, 0.13, 0.16], [0, 0.62, 0], "fire"),
  ];
}

/** A one-handed axe held upright: a haft and a wedge blade. */
export function axeParts(anchor: ModelVec3): readonly ModelPart[] {
  return [
    at(anchor, "cylinder", [0.055, 0.6, 0.055], [0, 0.1, 0], "bark"),
    at(anchor, "wedge", [0.07, 0.2, 0.3], [0, 0.34, 0.12], "stone"),
  ];
}
