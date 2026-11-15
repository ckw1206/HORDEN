/** `render/models/recipes/demons/fast-skitter` — Flitfiend (`16` §12.3): tall, thin, fin-winged. */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { DEMON_DIMS } from "./dims";
import { eyes, pair, part } from "./part";

const d = DEMON_DIMS.fast_skitter;

export const FAST_SKITTER_RECIPE: ModelRecipe = {
  meshKind: MESH_KIND.ENEMY_FAST,
  id: "fast_skitter",
  parts: [
    part(d, "sphere", [0.8, 0.34, 0.7], [0, 0.44, 0], "demon_fast"),
    part(d, "sphere", [0.95, 0.4, 0.9], [0, 0.8, 0.05], "demon_fast"),
    ...pair(d, "cone", [0.14, 0.4, 0.14], [0.3, 1.0, 0], "demon_fast"),
    ...eyes(d, [0.2, 0.14, 0.12], [0.24, 0.84, 0.45]),
    ...pair(d, "capsule", [0.14, 0.34, 0.14], [0.2, 0.17, 0], "demon_fast"),
    ...pair(d, "wedge", [0.5, 0.3, 0.1], [0.6, 0.56, -0.1], "demon_fast"),
    part(d, "cone", [0.1, 0.4, 0.1], [0, 0.3, -0.45], "demon_fast", [-60, 0, 0]),
    ...pair(d, "wedge", [0.4, 0.36, 0.06], [0.5, 0.78, -0.2], "demon_fast", 35),
    ...pair(d, "octahedron", [0.1, 0.12, 0.1], [0.3, 1.22, 0], "demon_glow"),
    part(d, "cone", [0.08, 0.1, 0.08], [0, 0.7, 0.47], "demon_horn", [180, 0, 0]),
  ],
  outline: "unit",
  anim: { bobHz: 2.4, squash: 1.6, cyclesPerM: 0.8, lean: 1.6, waddle: 0.4 },
};
