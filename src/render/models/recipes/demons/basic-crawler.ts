/**
 * `render/models/recipes/demons/basic-crawler` — Gloomimp (`16` §12.3): a squat,
 * wide-grinning imp, jointed per the model standard (`23` §5). {@link gloomimpRig} is shared
 * with the Gloomlord, which grows the same silhouette class.
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelPart, ModelRecipe } from "../../types";
import { limbPart, rig, type JointGroup, type Rig } from "../rig";
import { DEMON_DIMS, type Dims } from "./dims";
import { eyes, pair, part } from "./part";

/** Extra parts a variant (the Gloomlord) adds to the shared imp. */
export interface GloomimpExtras {
  readonly torso?: readonly ModelPart[];
  readonly head?: readonly ModelPart[];
  readonly arm?: readonly ModelPart[];
}

/** The Gloomimp's jointed parts at the given collider extents. */
export function gloomimpRig(d: Dims, extras: GloomimpExtras = {}): Rig {
  const shoulder = [0.45, 0.55, 0.12] as const;
  const hand = [0.62, 0.3, 0.12] as const;
  const head: JointGroup = {
    parts: [
      part(d, "sphere", [1.25, 0.48, 1.1], [0, 0.7, 0.05], "demon_imp"),
      part(d, "sphere", [0.7, 0.08, 0.3], [0, 0.58, 0.52], "ink"),
      ...pair(d, "cone", [0.16, 0.24, 0.16], [0.4, 0.96, 0], "demon_horn", 15),
      ...eyes(d, [0.2, 0.14, 0.12], [0.28, 0.74, 0.5]),
      part(d, "cone", [0.08, 0.08, 0.08], [0.14, 0.55, 0.6], "demon_horn", [180, 0, 0]),
      part(d, "cone", [0.08, 0.08, 0.08], [-0.14, 0.55, 0.6], "demon_horn", [180, 0, 0]),
      ...(extras.head ?? []),
    ],
    pivot: [0, 0.5, 0.05],
  };
  const arm: JointGroup = {
    parts: [
      limbPart(d, shoulder, hand, 0.2, "demon_imp"),
      part(d, "sphere", [0.22, 0.2, 0.22], hand, "demon_imp"),
      ...(extras.arm ?? []),
    ],
    pivot: shoulder,
  };
  return rig({
    d,
    lift: 0.1,
    torso: [
      part(d, "sphere", [1.15, 0.5, 1.0], [0, 0.28, 0], "demon_imp"),
      part(d, "sphere", [0.6, 0.24, 0.3], [0, 0.26, 0.36], "demon_horn"),
      ...(extras.torso ?? []),
    ],
    head,
    arm,
    tail: {
      parts: [part(d, "cone", [0.12, 0.35, 0.12], [0, 0.2, -0.55], "demon_imp", [-70, 0, 0])],
      pivot: [0, 0.26, -0.4],
    },
    leg: { x: 0.3, hipY: 0.3, z: 0.05, thick: 0.22, color: "demon_imp", footColor: "demon_imp" },
  });
}

const GLOOMIMP = gloomimpRig(DEMON_DIMS.basic_crawler);

export const BASIC_CRAWLER_RECIPE: ModelRecipe = {
  meshKind: MESH_KIND.ENEMY_BASIC,
  id: "basic_crawler",
  parts: GLOOMIMP.parts,
  joints: GLOOMIMP.joints,
  outline: "unit",
  anim: { bobHz: 1.6, squash: 1.1, cyclesPerM: 0.55, lean: 1.0, waddle: 1.0 },
};
