/**
 * `render/models/recipes/objects/props` — the decoration props (`16` §12.4).
 *
 * Each prop is authored for a unit decoration slot, `(sx, sy, sz)` = `(1, 1, 1)` metre,
 * on a feet-centre pivot. The renderer instances a prop per kind and scales each instance
 * by its slot's AABB (`07` §2.2), so every prop fits its slot by construction. Trees,
 * rocks, bushes and crystals are outlined; tufts and flowers are not.
 */

import type { ModelPart, ModelVec3, PaletteToken } from "../../types";
import { bobOnly, scaledPart } from "./dims";
import type { UnlanedRecipe } from "./unlaned";

const SLOT_M = 1;
const PROP_SEGMENTS = 8;

function prop(
  shape: ModelPart["shape"],
  size: ModelVec3,
  offset: ModelVec3,
  color: PaletteToken,
  rotationDeg?: ModelVec3,
): ModelPart {
  return scaledPart(SLOT_M, shape, size, offset, color, rotationDeg, PROP_SEGMENTS);
}

/** The round tree: a bark trunk under two stacked crown spheres. */
export const TREE_ROUND: UnlanedRecipe = {
  id: "tree_round",
  parts: [
    prop("cylinder", [0.2, 0.5, 0.2], [0, 0.25, 0], "bark"),
    prop("sphere", [0.9, 0.5, 0.9], [0, 0.6, 0], "leaf_light"),
    prop("sphere", [0.9, 0.5, 0.9], [0, 0.8, 0], "leaf_dark"),
  ],
  outline: "unit",
  anim: bobOnly(0),
};

/** The rock: one stone icosahedron. */
export const ROCK: UnlanedRecipe = {
  id: "rock",
  parts: [prop("icosahedron", [1, 0.8, 1], [0, 0.4, 0], "stone")],
  outline: "unit",
  anim: bobOnly(0),
};

/** The bush: three overlapping leaf spheres. */
export const BUSH: UnlanedRecipe = {
  id: "bush",
  parts: [
    prop("sphere", [0.6, 0.6, 0.6], [-0.2, 0.3, 0.05], "leaf_light"),
    prop("sphere", [0.6, 0.6, 0.6], [0.2, 0.3, 0.05], "leaf_dark"),
    prop("sphere", [0.6, 0.6, 0.6], [0, 0.32, -0.2], "leaf_light"),
  ],
  outline: "unit",
  anim: bobOnly(0),
};

/** The region-3 crystal cluster: three octahedra in `sanctum_light`. */
export const CRYSTAL_CLUSTER: UnlanedRecipe = {
  id: "crystal_cluster",
  parts: [
    prop("octahedron", [0.4, 1.0, 0.4], [0, 0.5, 0], "sanctum_light"),
    prop("octahedron", [0.3, 0.7, 0.3], [0.28, 0.38, 0.1], "sanctum_light", [0, 0, -12]),
    prop("octahedron", [0.3, 0.6, 0.3], [-0.26, 0.33, -0.1], "sanctum_light", [0, 0, 12]),
  ],
  outline: "unit",
  anim: bobOnly(0),
};

function flower(id: string, color: PaletteToken): UnlanedRecipe {
  return {
    id,
    parts: [prop("sphere", [0.3, 0.3, 0.3], [0, 0.15, 0], color)],
    outline: "none",
    anim: bobOnly(0),
  };
}

/** The pink flower dot. */
export const FLOWER_PINK = flower("flower_pink", "flower_pink");
/** The gold flower dot. */
export const FLOWER_GOLD = flower("flower_gold", "flower_gold");
/** The white flower dot. */
export const FLOWER_WHITE = flower("flower_white", "flower_white");

/** The grass tuft: three crossed wedges in `grass_mid`. */
export const GRASS_TUFT: UnlanedRecipe = {
  id: "grass_tuft",
  parts: [
    prop("wedge", [0.6, 0.5, 0.08], [0, 0.25, 0], "grass_mid", [0, 0, 0]),
    prop("wedge", [0.6, 0.5, 0.08], [0, 0.25, 0], "grass_mid", [0, 60, 0]),
    prop("wedge", [0.6, 0.5, 0.08], [0, 0.25, 0], "grass_mid", [0, 120, 0]),
  ],
  outline: "none",
  anim: bobOnly(0),
};
