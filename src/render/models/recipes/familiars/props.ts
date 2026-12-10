/**
 * `render/models/recipes/familiars/props` — the held prop of each class (`09` §15.5,
 * `16` §12.2): a bow for the Archer, a staff for the Mage and a sword and shield for the Warrior, each
 * drawn from primitives at the creature's hand anchor. The prop parts merge into the
 * creature's single geometry, so a prop adds triangles and no draw call.
 *
 * An anchor is the prop's grip point, as `(×W, ×H, ×W)` fractions from the pivot like every
 * familiar part (`scale`). The Warrior's sword and shield is the default weapon type (`R-23.3`); the
 * greatsword prop arrives with the equipped weapon type in branch B4.
 */

import type { ModelPart, ModelVec3, PaletteToken } from "../../types";
import { part } from "./scale";

/** The tokens a prop may use: wood, metal, the staff's flame and the shield's blue face and gold rim. */
export const PROP_TOKENS: readonly PaletteToken[] = [
  "bark",
  "stone",
  "fire",
  "hero_warrior_tabard",
  "hero_warrior_trim",
];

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

/** The sword in the main hand: a grip, a crossguard and a blade (`R-23.3`). */
export function swordParts(anchor: ModelVec3): readonly ModelPart[] {
  return [
    at(anchor, "cylinder", [0.05, 0.16, 0.05], [0, 0, 0], "bark"),
    at(anchor, "box", [0.3, 0.05, 0.07], [0, 0.09, 0], "hero_warrior_trim"),
    at(anchor, "box", [0.07, 0.62, 0.03], [0, 0.42, 0], "stone"),
  ];
}

/**
 * The kite shield on the off hand: a gold rim behind a blue face and a gold boss (the star),
 * flat to the front of the arm. Colours are the `hero-warrior-*` tokens.
 */
export function shieldParts(anchor: ModelVec3): readonly ModelPart[] {
  return [
    at(anchor, "cone", [0.46, 0.5, 0.06], [0, 0, 0.08], "hero_warrior_trim", [180, 0, 0]),
    at(anchor, "cone", [0.38, 0.42, 0.07], [0, 0.01, 0.1], "hero_warrior_tabard", [180, 0, 0]),
    at(anchor, "octahedron", [0.14, 0.14, 0.08], [0, 0.07, 0.15], "hero_warrior_trim"),
  ];
}

/**
 * The Warrior's sword and shield. `anchor` is the `+x` hand (the character's left, facing `+Z`):
 * the kite shield rides it; the sword is in the mirrored `-x` right hand (sheet v2).
 */
export function swordShieldParts(anchor: ModelVec3): {
  readonly sword: readonly ModelPart[];
  readonly shield: readonly ModelPart[];
} {
  return {
    sword: swordParts([-anchor[0], anchor[1], anchor[2]]),
    shield: shieldParts(anchor),
  };
}
