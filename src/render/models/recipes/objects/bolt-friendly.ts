/**
 * `render/models/recipes/objects/bolt-friendly` — the player's projectile (`16` §12.4).
 *
 * The shell and tail are white so the `tint` lane writes the element colour over them.
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { PROJECTILE_DIAMETER_M, bobOnly, scaledPart } from "./dims";

const d = PROJECTILE_DIAMETER_M;

/** The `bolt_friendly` recipe, drawn in lane `UNSPECIFIED_OR_PROJECTILE`. */
export const BOLT_FRIENDLY: ModelRecipe = {
  meshKind: MESH_KIND.UNSPECIFIED_OR_PROJECTILE,
  id: "bolt_friendly",
  parts: [
    scaledPart(d, "sphere", [1.0, 1.0, 1.0], [0, 0, 0], "physical"),
    scaledPart(d, "sphere", [1.4, 1.4, 1.4], [0, 0, 0], "flower_white"),
    scaledPart(d, "wedge", [0.9, 0.9, 2.2], [0, 0, -1.4], "flower_white"),
  ],
  outline: "none",
  anim: bobOnly(0),
};
