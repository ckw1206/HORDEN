/**
 * `render/models/recipes/familiars/aquafin` — the finned water sprite (`16` §12.2). Jointed
 * per the model standard (`23` §5): the bow rides the left arm.
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { limbPart, rig } from "../rig";
import { HAND_ANCHORS, bowParts } from "./props";
import { FAMILIAR_DIMS, FAMILIAR_LIFT, mirrored, part } from "./scale";

const d = FAMILIAR_DIMS;
const GRIP = HAND_ANCHORS.aquafin;
const SHOULDER = [0.5, 0.5, GRIP[2]] as const;

const RIG = rig({
  d,
  lift: FAMILIAR_LIFT,
  torso: [
    part("sphere", [1.0, 0.36, 0.95], [0, 0.26, 0], "aqua_body"),
    part("sphere", [0.7, 0.2, 0.6], [0, 0.2, 0.3], "aqua_pale"),
  ],
  head: {
    parts: [
      part("sphere", [1.2, 0.48, 1.1], [0, 0.62, 0.05], "aqua_body"),
      ...mirrored("cone", [0.12, 0.26, 0.12], [0.62, 0.66, 0], "aqua_fin", [0, 0, -50]),
      ...mirrored("cone", [0.12, 0.26, 0.12], [0.62, 0.78, 0], "aqua_fin", [0, 0, -50]),
      part("wedge", [0.12, 0.3, 0.5], [0, 0.82, -0.1], "aqua_fin"),
      ...mirrored("sphere", [0.18, 0.12, 0.1], [0.26, 0.64, 0.48], "ink"),
      ...mirrored("sphere", [0.06, 0.04, 0.04], [0.24, 0.68, 0.53], "aqua_pale"),
      ...mirrored("sphere", [0.16, 0.04, 0.06], [0.42, 0.57, 0.42], "aqua_fin"),
      part("cylinder", [0.04, 0.14, 0.04], [0, 0.92, 0.25], "aqua_fin", [30, 0, 0]),
      part("octahedron", [0.14, 0.1, 0.14], [0, 0.99, 0.33], "aqua_pale"),
    ],
    pivot: [0, 0.46, 0.05],
  },
  tail: {
    parts: [part("wedge", [0.25, 0.28, 0.7], [0, 0.28, -0.7], "aqua_fin")],
    pivot: [0, 0.28, -0.4],
  },
  arm: {
    parts: [
      limbPart(d, SHOULDER, GRIP, 0.2, "aqua_body"),
      part("sphere", [0.2, 0.16, 0.2], GRIP, "aqua_pale"),
    ],
    pivot: SHOULDER,
    amp: 0.5,
    leftOnly: bowParts([GRIP[0], GRIP[1] - FAMILIAR_LIFT, GRIP[2]]),
  },
  leg: { x: 0.3, hipY: 0.26, z: 0.1, thick: 0.22, color: "aqua_body", footColor: "aqua_fin" },
});

export const AQUAFIN: ModelRecipe = {
  meshKind: MESH_KIND.PLAYER_AQUAFIN,
  id: "aquafin",
  parts: RIG.parts,
  joints: RIG.joints,
  outline: "unit",
  anim: { bobHz: 1.0, squash: 1.3, cyclesPerM: 0.45, lean: 0.8, waddle: 1.0 },
};
