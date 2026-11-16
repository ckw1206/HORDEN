/**
 * `render/models/recipes/familiars/aquafin` — the finned water sprite (`16` §12.2).
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { HAND_ANCHORS, bowParts } from "./props";
import { mirrored, part } from "./scale";

/** The `aquafin` recipe, drawn in lane `PLAYER_AQUAFIN`. */
export const AQUAFIN: ModelRecipe = {
  meshKind: MESH_KIND.PLAYER_AQUAFIN,
  id: "aquafin",
  parts: [
    part("sphere", [1.0, 0.36, 0.95], [0, 0.26, 0], "aqua_body"),
    part("sphere", [0.7, 0.2, 0.6], [0, 0.2, 0.3], "aqua_pale"),
    part("sphere", [1.2, 0.48, 1.1], [0, 0.62, 0.05], "aqua_body"),
    ...mirrored("cone", [0.12, 0.26, 0.12], [0.62, 0.66, 0], "aqua_fin", [0, 0, -50]),
    ...mirrored("cone", [0.12, 0.26, 0.12], [0.62, 0.78, 0], "aqua_fin", [0, 0, -50]),
    part("wedge", [0.12, 0.3, 0.5], [0, 0.82, -0.1], "aqua_fin"),
    ...mirrored("sphere", [0.18, 0.12, 0.1], [0.26, 0.64, 0.48], "ink"),
    ...mirrored("sphere", [0.06, 0.04, 0.04], [0.24, 0.68, 0.53], "aqua_pale"),
    part("wedge", [0.25, 0.28, 0.7], [0, 0.28, -0.7], "aqua_fin"),
    ...mirrored("sphere", [0.3, 0.08, 0.22], [0.5, 0.04, 0.1], "aqua_fin"),
    ...mirrored("sphere", [0.16, 0.04, 0.06], [0.42, 0.57, 0.42], "aqua_fin"),
    part("cylinder", [0.04, 0.14, 0.04], [0, 0.92, 0.25], "aqua_fin", [30, 0, 0]),
    part("octahedron", [0.14, 0.1, 0.14], [0, 0.99, 0.33], "aqua_pale"),
    ...bowParts(HAND_ANCHORS.aquafin),
  ],
  outline: "unit",
  anim: { bobHz: 1.0, squash: 1.3, cyclesPerM: 0.45, lean: 0.8, waddle: 1.0 },
};
