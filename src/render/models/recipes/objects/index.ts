/**
 * `render/models/recipes/objects` — the recipes for projectiles, pickups, the portal and props (`16` §12.4).
 *
 * The model registry reads {@link OBJECT_RECIPES} for the models drawn through a
 * mesh-kind lane, and {@link PROP_RECIPES} and {@link PORTAL_RECIPE} for the two that
 * have no lane (`./unlaned`). Each recipe is one entry in its list (`10` §8 R20).
 */

import type { ModelRecipe } from "../../types";
import { BOLT_FRIENDLY } from "./bolt-friendly";
import { BOLT_HOSTILE } from "./bolt-hostile";
import { HEAL_GLOBE } from "./heal-globe";
import { PORTAL } from "./portal";
import {
  BUSH,
  CRYSTAL_CLUSTER,
  FLOWER_GOLD,
  FLOWER_PINK,
  FLOWER_WHITE,
  GRASS_TUFT,
  ROCK,
  TREE_ROUND,
} from "./props";
import type { UnlanedRecipe } from "./unlaned";
import { LOOT_RECIPES } from "./loot";
import { LODESTONE, MENDING_SIGIL } from "./lodestone";
import { XP_ORB } from "./xp-orb";

export type { UnlanedRecipe } from "./unlaned";

/** The lane-bound recipes this directory owns. */
export const OBJECT_RECIPES: readonly ModelRecipe[] = [
  BOLT_FRIENDLY,
  BOLT_HOSTILE,
  XP_ORB,
  HEAL_GLOBE,
  ...LOOT_RECIPES,
  LODESTONE,
  MENDING_SIGIL,
];

/** The decoration props, each authored for a unit slot. */
export const PROP_RECIPES: readonly UnlanedRecipe[] = [
  TREE_ROUND,
  ROCK,
  BUSH,
  CRYSTAL_CLUSTER,
  FLOWER_PINK,
  FLOWER_GOLD,
  FLOWER_WHITE,
  GRASS_TUFT,
];

/** The stage portal. */
export const PORTAL_RECIPE: UnlanedRecipe = PORTAL;
