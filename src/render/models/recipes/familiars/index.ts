/**
 * `render/models/recipes/familiars` — the recipes for the three familiars (`16` §12.2).
 *
 * The model registry reads {@link FAMILIAR_RECIPES}; each recipe is one file plus one
 * entry in this list (`10` §8 R20).
 */

import type { ModelRecipe } from "../../types";
import { AQUAFIN } from "./aquafin";
import { EMBERLING } from "./emberling";
import { THORNBACK } from "./thornback";

/** The recipes this directory owns. */
export const FAMILIAR_RECIPES: readonly ModelRecipe[] = [EMBERLING, AQUAFIN, THORNBACK];
