/**
 * `render/models/registry` — the model registry, keyed by mesh-kind lane (`10` §8 R20,
 * `09` §11.11, `16` §12.1). L4, headless: data only.
 *
 * It gathers the recipe lists into one table indexed by lane, checks at load that every
 * lane has exactly one recipe, and derives what the renderer needs from the recipe's
 * parts: the model's height and whether it is centred on its pivot. Adding a model is one
 * recipe file plus one line in its list; nothing here branches on a model.
 */

import { MESH_KIND, type MeshKindId } from "@/core/contracts";
import { LOD_TRIANGLE_THRESHOLD, buildModelGeometry, triangleCount } from "./build";
import { DEMON_RECIPES } from "./recipes/demons";
import { FAMILIAR_RECIPES } from "./recipes/familiars";
import { OBJECT_RECIPES, PORTAL_RECIPE, PROP_RECIPES, type UnlanedRecipe } from "./recipes/objects";
import type { ModelRecipe } from "./types";
import { assertModel } from "./validate";

/** What a lane draws, which decides its instance capacity. */
export type LaneClass = "player" | "enemy" | "projectile" | "pickup" | "loot";

/** One class per lane; the `Record` type makes a lane without one a compile error. */
const LANE_CLASS: Readonly<Record<MeshKindId, LaneClass>> = {
  [MESH_KIND.UNSPECIFIED_OR_PROJECTILE]: "projectile",
  [MESH_KIND.ENEMY_BASIC]: "enemy",
  [MESH_KIND.ENEMY_ELITE]: "enemy",
  [MESH_KIND.BOSS]: "enemy",
  [MESH_KIND.PLAYER]: "player",
  [MESH_KIND.XP_ORB]: "pickup",
  [MESH_KIND.HEAL_GLOBE]: "pickup",
  [MESH_KIND.ENEMY_FAST]: "enemy",
  [MESH_KIND.ENEMY_TANK]: "enemy",
  [MESH_KIND.ENEMY_RANGED]: "enemy",
  [MESH_KIND.ENEMY_EXPLOSIVE]: "enemy",
  [MESH_KIND.ENEMY_TREASURE]: "enemy",
  [MESH_KIND.ELITE_STORMSHELL]: "enemy",
  [MESH_KIND.BOSS_FINAL]: "enemy",
  [MESH_KIND.PLAYER_AQUAFIN]: "player",
  [MESH_KIND.PLAYER_THORNBACK]: "player",
  [MESH_KIND.PROJECTILE_HOSTILE]: "projectile",
  [MESH_KIND.LOOT_GEAR_COMMON]: "loot",
  [MESH_KIND.LOOT_GEAR_RARE]: "loot",
  [MESH_KIND.LOOT_GEAR_EPIC]: "loot",
  [MESH_KIND.LOOT_GEAR_ULTIMATE]: "loot",
  [MESH_KIND.LOOT_EMBER_SHARD]: "loot",
  [MESH_KIND.LOOT_AETHER_CORE]: "loot",
  [MESH_KIND.GOLD_COIN]: "loot",
  [MESH_KIND.GOLD_POUCH]: "loot",
  [MESH_KIND.GOLD_HEAP]: "loot",
  [MESH_KIND.LOOT_LODESTONE]: "loot",
  [MESH_KIND.LOOT_MENDING_SIGIL]: "loot",
};

/**
 * A model is centred on its pivot (a projectile or a pickup) when its parts reach below the
 * pivot at least this fraction as far as they reach above it. A feet-pivot model may sink
 * a few parts (roots, tendrils) under the ground and stays well under it.
 */
const CENTRED_BELOW_FRACTION = 0.5;

/**
 * How far a centred model (a projectile or a pickup) is lifted above the entity's ground
 * position so it reads at about chest height rather than half sunk into the floor, metres.
 * A presentation choice with no rule ID.
 */
export const CENTRED_LIFT_M = 0.25;

/** One lane's model and what is derived from it. */
export interface LaneModel {
  readonly meshKind: MeshKindId;
  readonly recipe: ModelRecipe;
  readonly cls: LaneClass;
  /** Whether the lane draws the boss outline (`09` §10.9): a boss's facing is owned
   * by the boss aim path, so the derived movement heading must never drive it (`R-12.14`). */
  readonly boss: boolean;
  /** Whether the recipe declares joints, so its geometry carries the joint attributes (`R-27.2`). */
  readonly jointed: boolean;
  /** Top of the model above its pivot, metres (rotations ignored). */
  readonly heightM: number;
  /** Lift above the entity's ground position: `0` for a feet-pivot model. */
  readonly liftM: number;
  /** Triangles of the full model body (`13` §7.5). */
  readonly bodyTriangles: number;
  /** Triangles of the coarse body; equal to `bodyTriangles` when the lane has no coarse level (`13` §7.5). */
  readonly coarseTriangles: number;
  /** Whether the body exceeds `LOD_TRIANGLE_THRESHOLD`, so the lane declares a coarse level (`13` §7.5). */
  readonly hasLod: boolean;
}

/** Top and bottom of a recipe's parts along Y, from each part's offset and half size (rotations ignored). */
export function modelExtentY(recipe: Pick<ModelRecipe, "parts">): { min: number; max: number } {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const part of recipe.parts) {
    min = Math.min(min, part.offset[1] - part.size[1] / 2);
    max = Math.max(max, part.offset[1] + part.size[1] / 2);
  }
  return { min, max };
}

/** The lane values, ascending. */
export const LANE_IDS: readonly MeshKindId[] = (Object.values(MESH_KIND) as MeshKindId[])
  .slice()
  .sort((a, b) => a - b);

/** How many lanes are defined. */
export const LANE_COUNT = LANE_IDS.length;

/** `R-27.6`: a regular enemy and a player lane must be jointed; a boss stays rigid until its glTF lands (`23` §8). */
export function laneRequiresJoints(cls: LaneClass, recipe: Pick<ModelRecipe, "outline">): boolean {
  return cls === "player" || (cls === "enemy" && recipe.outline !== "boss");
}

/** The source file of a recipe, from the repository root, for a validation message (`R-27.6`). */
function recipeFile(recipe: ModelRecipe): string {
  const dir = FAMILIAR_RECIPES.includes(recipe)
    ? "familiars"
    : DEMON_RECIPES.includes(recipe)
      ? "demons"
      : "objects";
  // Object recipes share files by kind, so name the directory for them.
  return dir === "objects"
    ? "src/render/models/recipes/objects/"
    : `src/render/models/recipes/${dir}/${recipe.id.replace(/_/g, "-")}.ts`;
}

/** The recipes the registry reads, in lane-independent order. */
export const ALL_LANE_RECIPES: readonly ModelRecipe[] = [
  ...FAMILIAR_RECIPES,
  ...DEMON_RECIPES,
  ...OBJECT_RECIPES,
];

/** Build the lane table, throwing on a lane with no recipe or with two. */
function buildLaneModels(recipes: readonly ModelRecipe[]): readonly LaneModel[] {
  const byLane: (ModelRecipe | undefined)[] = [];
  for (const recipe of recipes) {
    if (byLane[recipe.meshKind] !== undefined) {
      throw new Error(
        `render/models: lane ${recipe.meshKind} has two recipes ("${byLane[recipe.meshKind]!.id}" and "${recipe.id}") (16 §12.1).`,
      );
    }
    byLane[recipe.meshKind] = recipe;
  }
  return LANE_IDS.map((lane, index) => {
    const recipe = byLane[lane];
    if (recipe === undefined) {
      throw new Error(`render/models: lane ${lane} has no recipe (16 §12.1).`);
    }
    if (lane !== index) {
      throw new Error(
        `render/models: lanes must be dense from 0, but lane ${lane} is at ${index}.`,
      );
    }
    assertModel(recipe, {
      file: recipeFile(recipe),
      requiresJoints: laneRequiresJoints(LANE_CLASS[lane], recipe),
    });
    const extent = modelExtentY(recipe);
    const body = buildModelGeometry(recipe);
    const bodyTriangles = triangleCount(body);
    body.dispose();
    const centred = -extent.min >= CENTRED_BELOW_FRACTION * extent.max;
    const hasLod = bodyTriangles > LOD_TRIANGLE_THRESHOLD;
    // A lane that declares a coarse level has it counted in this same load-time pass, so
    // the LOD accounting reads these numbers instead of rebuilding geometry (`13` §7.5).
    let coarseTriangles = bodyTriangles;
    if (hasLod) {
      const coarse = buildModelGeometry(recipe, 1);
      coarseTriangles = triangleCount(coarse);
      coarse.dispose();
    }
    return {
      meshKind: lane,
      recipe,
      cls: LANE_CLASS[lane],
      boss: recipe.outline === "boss",
      jointed: recipe.joints !== undefined,
      heightM: extent.max - (centred ? extent.min : 0),
      liftM: centred ? CENTRED_LIFT_M : 0,
      bodyTriangles,
      coarseTriangles,
      hasLod,
    };
  });
}

/** The lane table, indexed by lane value. */
export const LANE_MODELS: readonly LaneModel[] = buildLaneModels(ALL_LANE_RECIPES);

/** The decoration props, each authored for a unit slot (`16` §12.4). */
export const PROP_MODELS: readonly UnlanedRecipe[] = PROP_RECIPES;

/** The stage portal, built when a later phase places it (`16` §12.4). */
export const PORTAL_MODEL: UnlanedRecipe = PORTAL_RECIPE;

/**
 * The table index for a lane value. A value that is not a defined whole lane draws as
 * lane 0, the fallback of `09` §11.9, never as another archetype.
 */
export function laneIndexForMeshKind(meshKind: number): number {
  if (Number.isInteger(meshKind) && meshKind >= 0 && meshKind < LANE_COUNT) return meshKind;
  return MESH_KIND.UNSPECIFIED_OR_PROJECTILE;
}
