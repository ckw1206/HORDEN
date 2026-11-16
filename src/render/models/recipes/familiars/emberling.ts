/**
 * `render/models/recipes/familiars/emberling` — the fire-fox cub (`16` §12.2).
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { HAND_ANCHORS, staffParts } from "./props";
import { mirrored, part } from "./scale";

/** The `emberling` recipe, drawn in lane `PLAYER`. */
export const EMBERLING: ModelRecipe = {
  meshKind: MESH_KIND.PLAYER,
  id: "emberling",
  parts: [
    part("sphere", [1.0, 0.34, 0.9], [0, 0.24, 0], "ember_body"),
    part("sphere", [1.15, 0.46, 1.05], [0, 0.6, 0.05], "ember_body"),
    ...mirrored("cone", [0.3, 0.22, 0.3], [0.38, 0.9, 0], "ember_body"),
    part("sphere", [0.42, 0.12, 0.36], [0, 0.52, 0.5], "ember_cream"),
    part("sphere", [0.1, 0.05, 0.08], [0, 0.55, 0.66], "ink"),
    ...mirrored("sphere", [0.17, 0.11, 0.1], [0.24, 0.62, 0.47], "ink"),
    ...mirrored("sphere", [0.06, 0.04, 0.04], [0.22, 0.66, 0.52], "ember_cream"),
    part("cone", [0.32, 0.46, 0.32], [0, 0.34, -0.6], "ember_flame", [-65, 0, 0]),
    part("octahedron", [0.2, 0.2, 0.2], [0, 0.48, -0.9], "ember_flame"),
    ...mirrored("sphere", [0.24, 0.1, 0.24], [0.28, 0.05, 0.22], "ember_cream"),
    ...mirrored("sphere", [0.24, 0.1, 0.24], [0.28, 0.05, -0.22], "ember_cream"),
    part("cone", [0.34, 0.14, 0.2], [0, 0.33, 0.4], "ember_cream", [180, 0, 0]),
    ...mirrored("cone", [0.16, 0.13, 0.16], [0.38, 0.89, 0.08], "ember_cream"),
    ...mirrored("cone", [0.16, 0.16, 0.16], [0.56, 0.55, 0.1], "ember_flame", [0, 0, -70]),
    part("octahedron", [0.12, 0.22, 0.12], [0, 0.6, -0.92], "ember_flame"),
    ...staffParts(HAND_ANCHORS.emberling),
  ],
  outline: "unit",
  anim: { bobHz: 1.4, squash: 1.0, cyclesPerM: 0.5, lean: 1.0, waddle: 0.6 },
};
