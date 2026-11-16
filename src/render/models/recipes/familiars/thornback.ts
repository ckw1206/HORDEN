/**
 * `render/models/recipes/familiars/thornback` — the spined armour-shell cub (`16` §12.2).
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { HAND_ANCHORS, axeParts } from "./props";
import { mirrored, part } from "./scale";

/** The `thornback` recipe, drawn in lane `PLAYER_THORNBACK`. */
export const THORNBACK: ModelRecipe = {
  meshKind: MESH_KIND.PLAYER_THORNBACK,
  id: "thornback",
  parts: [
    part("sphere", [1.15, 0.42, 1.1], [0, 0.28, -0.05], "thorn_shell"),
    part("sphere", [1.0, 0.42, 0.95], [0, 0.55, 0.35], "thorn_body"),
    part("cone", [0.22, 0.28, 0.22], [0, 0.52, -0.3], "leaf_light"),
    ...mirrored("cone", [0.22, 0.28, 0.22], [0.3, 0.46, -0.15], "leaf_light"),
    ...mirrored("cone", [0.22, 0.28, 0.22], [0.32, 0.4, -0.45], "leaf_light"),
    part("sphere", [0.4, 0.12, 0.34], [0, 0.48, 0.7], "thorn_belly"),
    part("sphere", [0.1, 0.05, 0.08], [0, 0.5, 0.85], "ink"),
    ...mirrored("sphere", [0.17, 0.11, 0.1], [0.24, 0.6, 0.74], "ink"),
    ...mirrored("sphere", [0.22, 0.16, 0.18], [0.4, 0.8, 0.3], "thorn_body"),
    ...mirrored("sphere", [0.26, 0.1, 0.26], [0.3, 0.05, 0.22], "thorn_belly"),
    ...mirrored("sphere", [0.26, 0.1, 0.26], [0.3, 0.05, -0.22], "thorn_belly"),
    part("torus", [1.12, 0.5, 0.05], [0, 0.2, -0.05], "thorn_belly", [90, 0, 0]),
    part("cone", [0.2, 0.22, 0.2], [0, 0.14, -0.62], "thorn_body", [-70, 0, 0]),
    part("cone", [0.12, 0.1, 0.12], [0, 0.24, -0.62], "leaf_light"),
    ...axeParts(HAND_ANCHORS.thornback),
  ],
  outline: "unit",
  anim: { bobHz: 0.9, squash: 0.7, cyclesPerM: 0.4, lean: 0.6, waddle: 1.2 },
};
