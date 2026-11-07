/**
 * `render/models/recipes/demons` — the recipes for the demon archetypes, the Gilded Imp, elites and bosses (`16` §12.3).
 *
 * The model registry reads {@link DEMON_RECIPES}; each recipe is one file plus one
 * entry in this list (`10` §8 R20).
 */

import type { ModelRecipe } from "../../types";
import { BASIC_CRAWLER_RECIPE } from "./basic-crawler";
import { ELITE_ALPHA_RECIPE } from "./elite-alpha";
import { ELITE_STORMSHELL_RECIPE } from "./elite-stormshell";
import { EXPLOSIVE_BLOOM_RECIPE } from "./explosive-bloom";
import { FAST_SKITTER_RECIPE } from "./fast-skitter";
import { FINALBOSS_ROOTHEART_RECIPE } from "./finalboss-rootheart";
import { GUARDIAN_ROOTBEAST_RECIPE } from "./guardian-rootbeast";
import { RANGED_SPITTER_RECIPE } from "./ranged-spitter";
import { TANK_BULWARK_RECIPE } from "./tank-bulwark";
import { TREASURE_IMP_RECIPE } from "./treasure-imp";

export { DEMON_DIMS } from "./dims";
export type { Dims } from "./dims";

/** The recipes this directory owns. */
export const DEMON_RECIPES: readonly ModelRecipe[] = [
  BASIC_CRAWLER_RECIPE,
  FAST_SKITTER_RECIPE,
  TANK_BULWARK_RECIPE,
  RANGED_SPITTER_RECIPE,
  EXPLOSIVE_BLOOM_RECIPE,
  TREASURE_IMP_RECIPE,
  ELITE_ALPHA_RECIPE,
  ELITE_STORMSHELL_RECIPE,
  GUARDIAN_ROOTBEAST_RECIPE,
  FINALBOSS_ROOTHEART_RECIPE,
];
