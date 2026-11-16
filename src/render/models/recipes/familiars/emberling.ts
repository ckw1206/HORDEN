/**
 * `render/models/recipes/familiars/emberling` — the fire-fox cub (`16` §12.2). Jointed per
 * the model standard (`23` §5): the staff rides the left arm.
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { limbPart, rig } from "../rig";
import { HAND_ANCHORS, staffParts } from "./props";
import { FAMILIAR_DIMS, FAMILIAR_LIFT, mirrored, part } from "./scale";

const d = FAMILIAR_DIMS;
const GRIP = HAND_ANCHORS.emberling;
const SHOULDER = [0.45, 0.5, GRIP[2]] as const;

const RIG = rig({
  d,
  lift: FAMILIAR_LIFT,
  torso: [
    part("sphere", [1.0, 0.34, 0.9], [0, 0.24, 0], "ember_body"),
    part("cone", [0.34, 0.14, 0.2], [0, 0.33, 0.4], "ember_cream", [180, 0, 0]),
  ],
  head: {
    parts: [
      part("sphere", [1.15, 0.46, 1.05], [0, 0.6, 0.05], "ember_body"),
      ...mirrored("cone", [0.3, 0.22, 0.3], [0.38, 0.9, 0], "ember_body"),
      part("sphere", [0.42, 0.12, 0.36], [0, 0.52, 0.5], "ember_cream"),
      part("sphere", [0.1, 0.05, 0.08], [0, 0.55, 0.66], "ink"),
      ...mirrored("sphere", [0.17, 0.11, 0.1], [0.24, 0.62, 0.47], "ink"),
      ...mirrored("sphere", [0.06, 0.04, 0.04], [0.22, 0.66, 0.52], "ember_cream"),
      ...mirrored("cone", [0.16, 0.13, 0.16], [0.38, 0.89, 0.08], "ember_cream"),
      ...mirrored("cone", [0.16, 0.16, 0.16], [0.56, 0.55, 0.1], "ember_flame", [0, 0, -70]),
    ],
    pivot: [0, 0.45, 0.05],
  },
  tail: {
    parts: [
      part("cone", [0.32, 0.46, 0.32], [0, 0.34, -0.6], "ember_flame", [-65, 0, 0]),
      part("octahedron", [0.2, 0.2, 0.2], [0, 0.48, -0.9], "ember_flame"),
      part("octahedron", [0.12, 0.22, 0.12], [0, 0.6, -0.92], "ember_flame"),
    ],
    pivot: [0, 0.34, -0.45],
  },
  arm: {
    parts: [
      limbPart(d, SHOULDER, GRIP, 0.2, "ember_body"),
      part("sphere", [0.2, 0.16, 0.2], GRIP, "ember_cream"),
    ],
    pivot: SHOULDER,
    amp: 0.5,
    leftOnly: staffParts([GRIP[0], GRIP[1] - FAMILIAR_LIFT, GRIP[2]]),
  },
  leg: { x: 0.28, hipY: 0.26, z: 0.05, thick: 0.22, color: "ember_body", footColor: "ember_cream" },
});

/** The `emberling` recipe, drawn in lane `PLAYER`. */
export const EMBERLING: ModelRecipe = {
  meshKind: MESH_KIND.PLAYER,
  id: "emberling",
  parts: RIG.parts,
  joints: RIG.joints,
  outline: "unit",
  anim: { bobHz: 1.4, squash: 1.0, cyclesPerM: 0.5, lean: 1.0, waddle: 0.6 },
};
