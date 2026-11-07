/**
 * `render/models/recipes/objects` — the recipes for projectiles, pickups, the portal and props (`16` §12.4).
 *
 * The model registry reads {@link OBJECT_RECIPES}; each recipe is one file plus one
 * entry in this list (`10` §8 R20). The list is empty until those recipes are authored.
 */

import type { ModelRecipe } from "../../types";

/** The recipes this directory owns. */
export const OBJECT_RECIPES: readonly ModelRecipe[] = [];
