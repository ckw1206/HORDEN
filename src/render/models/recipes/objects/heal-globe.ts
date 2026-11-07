/**
 * `render/models/recipes/objects/heal-globe` — the healing globe (`16` §12.4).
 *
 * A sphere with a white plus sign on its `+Z` face.
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { PICKUP_DIAMETER_M, bobOnly, scaledPart } from "./dims";

const d = PICKUP_DIAMETER_M;

/** The `heal_globe` recipe, drawn in lane `HEAL_GLOBE`. */
export const HEAL_GLOBE: ModelRecipe = {
  meshKind: MESH_KIND.HEAL_GLOBE,
  id: "heal_globe",
  parts: [
    scaledPart(d, "sphere", [1.4, 1.4, 1.4], [0, 0, 0], "orb_heal"),
    scaledPart(d, "box", [1.0, 0.3, 0.3], [0, 0, 0.7], "flower_white"),
    scaledPart(d, "box", [0.3, 1.0, 0.3], [0, 0, 0.7], "flower_white"),
  ],
  outline: "none",
  anim: bobOnly(1.0),
};
