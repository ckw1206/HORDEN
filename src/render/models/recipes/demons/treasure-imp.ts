/** `render/models/recipes/demons/treasure-imp` — Gilded Imp (`16` §12.3): a sack-carrying scamperer. */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { DEMON_DIMS } from "./dims";
import { eyes, pair, part } from "./part";

const d = DEMON_DIMS.treasure_imp;

export const TREASURE_IMP_RECIPE: ModelRecipe = {
  meshKind: MESH_KIND.ENEMY_TREASURE,
  id: "treasure_imp",
  parts: [
    part(d, "sphere", [1.0, 0.4, 0.9], [0, 0.3, 0], "tint_imp_gold"),
    part(d, "sphere", [1.1, 0.42, 1.0], [0, 0.68, 0.05], "tint_imp_gold"),
    ...pair(d, "cone", [0.14, 0.4, 0.14], [0.55, 0.78, 0], "tint_imp_gold", 60),
    ...pair(d, "cone", [0.12, 0.18, 0.12], [0.28, 0.92, 0], "demon_horn"),
    ...eyes(d, [0.2, 0.14, 0.12], [0.26, 0.7, 0.46]),
    part(d, "sphere", [0.7, 0.3, 0.6], [0, 0.28, -0.55], "bark"),
    part(d, "cylinder", [0.3, 0.04, 0.3], [0, 0.5, -0.55], "flower_gold", [90, 0, 0]),
    ...pair(d, "sphere", [0.3, 0.1, 0.34], [0.26, 0.05, 0.05], "tint_imp_gold"),
    part(d, "cylinder", [0.22, 0.04, 0.22], [0.2, 0.44, -0.5], "flower_gold", [70, 0, 0]),
    part(d, "cylinder", [0.22, 0.04, 0.22], [-0.2, 0.44, -0.5], "flower_gold", [70, 0, 0]),
    part(d, "sphere", [0.4, 0.06, 0.2], [0, 0.58, 0.48], "ink"),
    part(d, "cone", [0.08, 0.08, 0.08], [0.1, 0.56, 0.56], "demon_horn", [180, 0, 0]),
    part(d, "cone", [0.08, 0.08, 0.08], [-0.1, 0.56, 0.56], "demon_horn", [180, 0, 0]),
  ],
  outline: "unit",
  anim: { bobHz: 2.2, squash: 1.6, cyclesPerM: 0.8, lean: 1.4, waddle: 0.6 },
};
