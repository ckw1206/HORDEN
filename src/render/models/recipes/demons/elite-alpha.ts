/**
 * `render/models/recipes/demons/elite-alpha` — Gloomlord (`16` §12.3): a Gloomimp grown
 * regal. It reuses the Gloomimp rig at the elite capsule and adds a gold crown and pads.
 * The crown ring is a torus turned 90° about X to lie flat.
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { gloomimpRig } from "./basic-crawler";
import { DEMON_DIMS } from "./dims";
import { ofH, pair, part } from "./part";

const d = DEMON_DIMS.elite_alpha;

const GLOOMLORD = gloomimpRig(d, {
  torso: [part(d, "wedge", [0.9, 0.5, 0.08], [0, 0.42, -0.5], "demon_tank")],
  head: [
    part(d, "torus", [0.8, 0.8, ofH(d, 0.16)], [0, 0.98, 0], "elite_gold", [90, 0, 0]),
    part(d, "cone", [0.12, 0.24, 0.12], [0, 1.06, 0.3], "elite_gold"),
    ...pair(d, "cone", [0.12, 0.24, 0.12], [0.3, 1.05, 0], "elite_gold"),
    part(d, "octahedron", [0.12, 0.12, 0.12], [0, 0.98, 0.42], "demon_glow"),
  ],
  arm: [part(d, "sphere", [0.42, 0.3, 0.42], [0.55, 0.52, 0.12], "elite_gold")],
});

export const ELITE_ALPHA_RECIPE: ModelRecipe = {
  meshKind: MESH_KIND.ENEMY_ELITE,
  id: "elite_alpha",
  parts: GLOOMLORD.parts,
  joints: GLOOMLORD.joints,
  outline: "unit",
  anim: { bobHz: 1.2, squash: 0.8, cyclesPerM: 0.45, lean: 0.7, waddle: 1.1 },
};
