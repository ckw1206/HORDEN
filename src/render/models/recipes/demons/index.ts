/**
 * `render/models/recipes/demons` — the recipes for the demon archetypes, the Gilded Imp, elites and bosses (`16` §12.3).
 *
 * The model registry reads {@link DEMON_RECIPES}; each recipe is one file plus one
 * entry in this list (`10` §8 R20). The list is empty until those recipes are authored.
 */

import type { ModelRecipe } from "../../types";

/** The recipes this directory owns. */
export const DEMON_RECIPES: readonly ModelRecipe[] = [];
