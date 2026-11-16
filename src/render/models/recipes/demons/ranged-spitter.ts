/**
 * `render/models/recipes/demons/ranged-spitter` — Bogcaster (`16` §12.3): an elongated
 * snout. The snout and its rim are cylinders turned 90° about X, so their local Y is the
 * length along Z and the table's height becomes their local Z. Jointed per `23` §5: the
 * snout rides the head, so it lifts and recoils with it.
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { limbPart, rig } from "../rig";
import { DEMON_DIMS } from "./dims";
import { eyes, ofH, pair, part } from "./part";

const d = DEMON_DIMS.ranged_spitter;

const SHOULDER = [0.42, 0.5, 0.2] as const;
const HAND = [0.56, 0.3, 0.2] as const;

const BOGCASTER = rig({
  d,
  lift: 0.1,
  torso: [
    part(d, "sphere", [1.0, 0.4, 0.9], [0, 0.3, 0], "demon_ranged"),
    part(d, "sphere", [0.6, 0.2, 0.5], [0, 0.22, 0.4], "demon_glow"),
    part(d, "sphere", [0.6, 0.34, 0.5], [0, 0.56, -0.48], "demon_glow"),
    part(d, "cone", [0.14, 0.14, 0.14], [0, 0.78, -0.5], "demon_horn"),
  ],
  head: {
    parts: [
      part(d, "sphere", [1.1, 0.38, 1.0], [0, 0.7, 0.05], "demon_ranged"),
      part(d, "cylinder", [0.4, 0.8, ofH(d, 0.3)], [0, 0.68, 0.65], "demon_ranged", [90, 0, 0]),
      part(d, "cylinder", [0.46, 0.12, ofH(d, 0.34)], [0, 0.68, 1.05], "demon_glow", [90, 0, 0]),
      ...pair(d, "cone", [0.16, 0.26, 0.16], [0.4, 0.94, 0], "demon_ranged"),
      ...eyes(d, [0.18, 0.12, 0.1], [0.3, 0.78, 0.4]),
      part(d, "octahedron", [0.12, 0.1, 0.12], [0, 0.6, 1.08], "demon_glow"),
    ],
    pivot: [0, 0.55, 0.05],
  },
  arm: {
    parts: [
      limbPart(d, SHOULDER, HAND, 0.2, "demon_ranged"),
      part(d, "sphere", [0.2, 0.16, 0.2], HAND, "demon_ranged"),
    ],
    pivot: SHOULDER,
  },
  leg: {
    x: 0.26,
    hipY: 0.3,
    z: 0.05,
    thick: 0.2,
    color: "demon_ranged",
    footColor: "demon_ranged",
  },
});

export const RANGED_SPITTER_RECIPE: ModelRecipe = {
  meshKind: MESH_KIND.ENEMY_RANGED,
  id: "ranged_spitter",
  parts: BOGCASTER.parts,
  joints: BOGCASTER.joints,
  outline: "unit",
  anim: { bobHz: 1.2, squash: 0.8, cyclesPerM: 0.5, lean: 0.8, waddle: 0.8 },
};
