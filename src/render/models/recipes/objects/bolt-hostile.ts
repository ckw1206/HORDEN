/**
 * `render/models/recipes/objects/bolt-hostile` — a demon's projectile (`16` §12.4).
 *
 * A `warning` shell around a pale core, so it never reads as the player's (`09` §10.11).
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { PROJECTILE_DIAMETER_M, bobOnly, scaledPart } from "./dims";

const d = PROJECTILE_DIAMETER_M;

/** The `bolt_hostile` recipe, drawn in lane `PROJECTILE_HOSTILE`. */
export const BOLT_HOSTILE: ModelRecipe = {
  meshKind: MESH_KIND.PROJECTILE_HOSTILE,
  id: "bolt_hostile",
  parts: [
    scaledPart(d, "sphere", [1.0, 1.0, 1.0], [0, 0, 0], "physical"),
    scaledPart(d, "sphere", [1.4, 1.4, 1.4], [0, 0, 0], "warning"),
  ],
  outline: "none",
  anim: bobOnly(0),
};
