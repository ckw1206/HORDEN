/**
 * `render/models/recipes/demons/explosive-bloom` — Blastling (`16` §12.3): a bulbous sac
 * with a fuse. The belt is a torus whose ring lies in local XY, turned 90° about X to lie
 * flat. The windup glow is a separate overlay kind (`09` §3.1, §8), not part of this model.
 * Jointed per `23` §5: the face and fuse are the head; it has no arms or tail.
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { rig } from "../rig";
import { DEMON_DIMS } from "./dims";
import { eyes, ofH, pair, part } from "./part";

const d = DEMON_DIMS.explosive_bloom;

const BLOOM = rig({
  d,
  lift: 0.1,
  torso: [
    part(d, "sphere", [1.25, 0.62, 1.25], [0, 0.34, 0], "demon_blast"),
    part(d, "torus", [1.2, 1.2, ofH(d, 0.12)], [0, 0.34, 0], "demon_glow", [90, 0, 0]),
  ],
  head: {
    parts: [
      part(d, "cone", [0.12, 0.3, 0.12], [0, 0.74, 0], "demon_horn"),
      part(d, "octahedron", [0.14, 0.14, 0.14], [0, 0.92, 0], "demon_glow"),
      ...eyes(d, [0.22, 0.16, 0.12], [0.28, 0.42, 0.55]),
      part(d, "sphere", [0.5, 0.08, 0.2], [0, 0.28, 0.58], "ink"),
      ...pair(d, "cone", [0.14, 0.2, 0.14], [0.14, 0.68, 0], "demon_blast", 55),
      part(d, "cone", [0.14, 0.2, 0.14], [0, 0.68, 0.14], "demon_blast", [55, 0, 0]),
      part(d, "cone", [0.14, 0.2, 0.14], [0, 0.68, -0.14], "demon_blast", [-55, 0, 0]),
    ],
    pivot: [0, 0.6, 0],
  },
  leg: { x: 0.3, hipY: 0.2, z: 0.1, thick: 0.22, color: "demon_blast", footColor: "demon_blast" },
});

export const EXPLOSIVE_BLOOM_RECIPE: ModelRecipe = {
  meshKind: MESH_KIND.ENEMY_EXPLOSIVE,
  id: "explosive_bloom",
  parts: BLOOM.parts,
  joints: BLOOM.joints,
  outline: "unit",
  anim: { bobHz: 3.0, squash: 2.0, cyclesPerM: 0.9, lean: 0.5, waddle: 1.5 },
};
