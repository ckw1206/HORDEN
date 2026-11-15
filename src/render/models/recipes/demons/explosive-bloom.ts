/**
 * `render/models/recipes/demons/explosive-bloom` — Blastling (`16` §12.3): a bulbous sac
 * with a fuse. The belt is a torus whose ring lies in local XY, turned 90° about X to lie
 * flat. The windup glow is a separate overlay kind (`09` §3.1, §8), not part of this model.
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { DEMON_DIMS } from "./dims";
import { eyes, ofH, pair, part } from "./part";

const d = DEMON_DIMS.explosive_bloom;

export const EXPLOSIVE_BLOOM_RECIPE: ModelRecipe = {
  meshKind: MESH_KIND.ENEMY_EXPLOSIVE,
  id: "explosive_bloom",
  parts: [
    part(d, "sphere", [1.25, 0.62, 1.25], [0, 0.34, 0], "demon_blast"),
    part(d, "torus", [1.2, 1.2, ofH(d, 0.12)], [0, 0.34, 0], "demon_glow", [90, 0, 0]),
    part(d, "cone", [0.12, 0.3, 0.12], [0, 0.74, 0], "demon_horn"),
    part(d, "octahedron", [0.14, 0.14, 0.14], [0, 0.92, 0], "demon_glow"),
    ...eyes(d, [0.22, 0.16, 0.12], [0.28, 0.42, 0.55]),
    part(d, "sphere", [0.5, 0.08, 0.2], [0, 0.28, 0.58], "ink"),
    ...pair(d, "sphere", [0.3, 0.1, 0.34], [0.3, 0.05, 0.1], "demon_blast"),
    ...pair(d, "cone", [0.14, 0.2, 0.14], [0.14, 0.68, 0], "demon_blast", 55),
    part(d, "cone", [0.14, 0.2, 0.14], [0, 0.68, 0.14], "demon_blast", [55, 0, 0]),
    part(d, "cone", [0.14, 0.2, 0.14], [0, 0.68, -0.14], "demon_blast", [-55, 0, 0]),
  ],
  outline: "unit",
  anim: { bobHz: 3.0, squash: 2.0, cyclesPerM: 0.9, lean: 0.5, waddle: 1.5 },
};
