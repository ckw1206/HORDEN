/**
 * `render/models/recipes/objects/xp-orb` — the experience gem (`16` §12.4).
 *
 * The renderer spins and bobs it; the recipe carries the bob rate.
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { PICKUP_DIAMETER_M, bobOnly, scaledPart } from "./dims";

const d = PICKUP_DIAMETER_M;

/** The `xp_orb` recipe, drawn in lane `XP_ORB`. */
export const XP_ORB: ModelRecipe = {
  meshKind: MESH_KIND.XP_ORB,
  id: "xp_orb",
  parts: [
    scaledPart(d, "octahedron", [1.4, 1.4, 1.4], [0, 0, 0], "orb_xp"),
    scaledPart(d, "icosahedron", [0.7, 0.7, 0.7], [0, 0, 0], "physical"),
  ],
  outline: "none",
  anim: bobOnly(1.2),
};
