/**
 * `render/models/recipes/demons/tank-bulwark` — Obsidian Brute (`16` §12.3): a broad block.
 * Jointed per `23` §5: heavy swinging arms, short stomping legs.
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { limbPart, rig } from "../rig";
import { DEMON_DIMS } from "./dims";
import { eyes, pair, part } from "./part";

const d = DEMON_DIMS.tank_bulwark;

const SHOULDER = [0.62, 0.58, 0.1] as const;
const FIST = [0.66, 0.22, 0.1] as const;

const BRUTE = rig({
  d,
  lift: 0.1,
  torso: [
    part(d, "box", [1.15, 0.5, 1.0], [0, 0.4, 0], "demon_tank"),
    part(d, "cone", [0.3, 0.3, 0.3], [0, 0.72, -0.45], "stone"),
    ...pair(d, "cone", [0.3, 0.3, 0.3], [0.3, 0.56, -0.45], "stone"),
    part(d, "box", [1.18, 0.06, 1.03], [0, 0.2, 0], "stone"),
  ],
  head: {
    parts: [
      part(d, "sphere", [0.8, 0.3, 0.75], [0, 0.86, 0.1], "demon_tank"),
      ...pair(d, "cone", [0.2, 0.34, 0.2], [0.38, 1.04, 0], "demon_horn", 25),
      ...eyes(d, [0.16, 0.1, 0.1], [0.22, 0.88, 0.4]),
      part(d, "box", [0.5, 0.08, 0.22], [0, 0.76, 0.42], "stone"),
      ...pair(d, "cone", [0.08, 0.12, 0.08], [0.17, 0.83, 0.5], "demon_horn"),
    ],
    pivot: [0, 0.74, 0.1],
  },
  arm: {
    parts: [
      part(d, "sphere", [0.4, 0.3, 0.4], [0.62, 0.58, 0.1], "stone"),
      limbPart(d, SHOULDER, FIST, 0.3, "demon_tank"),
      part(d, "sphere", [0.4, 0.3, 0.4], FIST, "stone"),
      part(d, "cone", [0.12, 0.14, 0.12], [0.66, 0.38, 0.28], "demon_horn"),
    ],
    pivot: SHOULDER,
  },
  leg: {
    x: 0.28,
    hipY: 0.3,
    thick: 0.3,
    color: "demon_tank",
    footColor: "demon_tank",
    foot: [0.4, 0.14, 0.5],
  },
});

export const TANK_BULWARK_RECIPE: ModelRecipe = {
  meshKind: MESH_KIND.ENEMY_TANK,
  id: "tank_bulwark",
  parts: BRUTE.parts,
  joints: BRUTE.joints,
  outline: "unit",
  anim: { bobHz: 0.8, squash: 0.5, cyclesPerM: 0.35, lean: 0.4, waddle: 1.4 },
};
