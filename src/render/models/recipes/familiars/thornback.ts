/**
 * `render/models/recipes/familiars/thornback` — the spined armour-shell cub (`16` §12.2).
 * Jointed per the model standard (`23` §5): the shield rides the left arm (+x) and the sword the right (-x).
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { limbPart, rig } from "../rig";
import { HAND_ANCHORS, swordShieldParts } from "./props";
import { FAMILIAR_DIMS, FAMILIAR_LIFT, mirrored, part } from "./scale";

const d = FAMILIAR_DIMS;
const GRIP = HAND_ANCHORS.thornback;
const PROP = swordShieldParts([GRIP[0], GRIP[1] - FAMILIAR_LIFT, GRIP[2]]);
const SHOULDER = [0.5, 0.5, GRIP[2]] as const;

const RIG = rig({
  d,
  lift: FAMILIAR_LIFT,
  torso: [
    part("sphere", [1.15, 0.42, 1.1], [0, 0.28, -0.05], "thorn_shell"),
    part("cone", [0.22, 0.28, 0.22], [0, 0.52, -0.3], "leaf_light"),
    ...mirrored("cone", [0.22, 0.28, 0.22], [0.3, 0.46, -0.15], "leaf_light"),
    ...mirrored("cone", [0.22, 0.28, 0.22], [0.32, 0.4, -0.45], "leaf_light"),
    part("torus", [1.12, 0.5, 0.05], [0, 0.2, -0.05], "thorn_belly", [90, 0, 0]),
  ],
  head: {
    parts: [
      part("sphere", [1.0, 0.42, 0.95], [0, 0.55, 0.35], "thorn_body"),
      part("sphere", [0.4, 0.12, 0.34], [0, 0.48, 0.7], "thorn_belly"),
      part("sphere", [0.1, 0.05, 0.08], [0, 0.5, 0.85], "ink"),
      ...mirrored("sphere", [0.17, 0.11, 0.1], [0.24, 0.6, 0.74], "ink"),
      ...mirrored("sphere", [0.22, 0.16, 0.18], [0.4, 0.8, 0.3], "thorn_body"),
    ],
    pivot: [0, 0.45, 0.2],
  },
  tail: {
    parts: [
      part("cone", [0.2, 0.22, 0.2], [0, 0.14, -0.62], "thorn_body", [-70, 0, 0]),
      part("cone", [0.12, 0.1, 0.12], [0, 0.24, -0.62], "leaf_light"),
    ],
    pivot: [0, 0.2, -0.5],
  },
  arm: {
    parts: [
      limbPart(d, SHOULDER, GRIP, 0.2, "thorn_body"),
      part("sphere", [0.22, 0.16, 0.22], GRIP, "thorn_belly"),
    ],
    pivot: SHOULDER,
    amp: 0.5,
    leftOnly: PROP.shield,
    rightOnly: PROP.sword,
  },
  leg: { x: 0.3, hipY: 0.24, z: 0.1, thick: 0.24, color: "thorn_body", footColor: "thorn_belly" },
});

export const THORNBACK: ModelRecipe = {
  meshKind: MESH_KIND.PLAYER_THORNBACK,
  id: "thornback",
  parts: RIG.parts,
  joints: RIG.joints,
  outline: "unit",
  anim: { bobHz: 0.9, squash: 0.7, cyclesPerM: 0.4, lean: 0.6, waddle: 1.2 },
};
