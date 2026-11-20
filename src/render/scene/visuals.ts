/**
 * `render/scene/visuals` — the mesh-kind → visual registry (`09` §3.1, `10` §8 R14).
 * L4, headless: data only, no three.js objects, so completeness is unit-testable.
 *
 * The snapshot's `meshKind` lane picks a row of {@link VISUALS}. The rows come from the
 * model registry (`render/models`, `16` §12.1): one per lane, in lane order, each carrying
 * the recipe, the instance capacity its class is bounded by, and the animation profile. A
 * lane the registry does not define draws as lane 0 (`09` §11.9), so a producer error is
 * visible rather than disguised as an archetype (`AGENTS.md` §5).
 */

import { MESH_KIND, type MeshKindId } from "@/core/contracts";
import {
  ENEMY_MODEL_FILES,
  LANE_COUNT,
  LANE_MODELS,
  laneIndexForMeshKind,
  type AnimProfile,
  type Animator,
  type LaneClass,
  type ModelRecipe,
} from "@/render/models";
import {
  ENEMY_INSTANCE_CAPACITY,
  PLAYER_INSTANCE_CAPACITY,
  LOOT_INSTANCE_CAPACITY,
  POOL_ORB_CAPACITY,
  PROJECTILE_INSTANCE_CAPACITY,
} from "./scene-config";

export { MESH_KIND };
export type { MeshKindId };

/** One lane's visual. */
export interface VisualSpec {
  /** The lane value this row answers to; equal to the row's index. */
  readonly meshKind: MeshKindId;
  /** The model's roster `objectId`, for diagnostics. */
  readonly id: string;
  readonly cls: LaneClass;
  /** Whether this lane draws a boss: its facing comes from the boss aim path, not
   * from a derived movement heading (`R-12.14`). */
  readonly boss: boolean;
  readonly recipe: ModelRecipe;
  /** Instance slots in this lane's pool, from the cap rule that bounds its class. */
  readonly capacity: number;
  /** Top of the model above its pivot, metres. */
  readonly heightM: number;
  /**
   * Radius of the model's ground footprint, metres: the mean of its parts' widest reach along
   * X and along Z (rotations ignored), the size a blob shadow is drawn from (`R-28.1`).
   */
  readonly footprintM: number;
  /** Lift above the entity's ground position, metres (`0` for a feet-pivot model). */
  readonly liftM: number;
  /** Whether the lane declares a coarse level and so owns a far instance pool (`13` §7.5). */
  readonly hasLod: boolean;
  /** Triangles of the full body, for the LOD accounting (`13` §7.5). */
  readonly bodyTriangles: number;
  /** Triangles of the coarse body; equals `bodyTriangles` with no coarse level (`13` §7.5). */
  readonly coarseTriangles: number;
}

/** The instance capacity of each class. */
const CLASS_CAPACITY: Readonly<Record<LaneClass, number>> = {
  player: PLAYER_INSTANCE_CAPACITY, // 09 §3.1: one per run
  enemy: ENEMY_INSTANCE_CAPACITY, // R-11.14 POOL_ENEMY_CAPACITY; a materialised boss takes an Enemy row
  projectile: PROJECTILE_INSTANCE_CAPACITY, // R-11.14 MAX_PROJECTILES_ALIVE
  pickup: POOL_ORB_CAPACITY, // 13 §5.5
  loot: LOOT_INSTANCE_CAPACITY, // R-23.12 LOOT_PICKUP_LIVE_MAX + R-23.19 GOLD_PICKUP_LIVE_MAX
};

/** The footprint radius of a recipe (`R-28.1`): the mean of its widest reach along X and along Z. */
export function footprintRadiusM(recipe: Pick<ModelRecipe, "parts">): number {
  let reachX = 0;
  let reachZ = 0;
  for (const part of recipe.parts) {
    reachX = Math.max(reachX, Math.abs(part.offset[0]) + part.size[0] / 2);
    reachZ = Math.max(reachZ, Math.abs(part.offset[2]) + part.size[2] / 2);
  }
  return (reachX + reachZ) / 2;
}

/**
 * The registry, indexed by `meshKind` lane value. A lane with a rigged model (`R-27.17`) is
 * accounted at the larger of its recipe and its model, so the frame's worst case (`13` §7.5) holds
 * whichever draws.
 */
export const VISUALS: readonly VisualSpec[] = LANE_MODELS.map((lane) => {
  const model = ENEMY_MODEL_FILES[lane.meshKind]?.triangles;
  return {
    meshKind: lane.meshKind,
    id: lane.recipe.id,
    cls: lane.cls,
    boss: lane.boss,
    recipe: lane.recipe,
    capacity: CLASS_CAPACITY[lane.cls],
    heightM: lane.heightM,
    footprintM: footprintRadiusM(lane.recipe),
    liftM: lane.liftM,
    hasLod: lane.hasLod || model !== undefined,
    bodyTriangles: Math.max(lane.bodyTriangles, model?.lod0 ?? 0),
    coarseTriangles: Math.max(lane.coarseTriangles, model?.lod1 ?? 0),
  };
});

/** How many kinds are defined. */
export const MESH_KIND_COUNT: number = LANE_COUNT;

/** The defined lane values, ascending. Index in {@link VISUALS} equals the lane value. */
export const MESH_KIND_IDS: readonly MeshKindId[] = VISUALS.map((visual) => visual.meshKind);

/** The animation profile of every lane, in lane order. */
export const ANIM_PROFILES: readonly AnimProfile[] = VISUALS.map((visual) => ({
  ...visual.recipe.anim,
  heightM: visual.heightM,
  liftM: visual.liftM,
}));

/**
 * `R-1.18` — draw every non-boss enemy lane at `scale` times its size (Puffed Up). The player,
 * projectiles, pickups and bosses keep their size.
 */
export function applyEnemyScale(animator: Pick<Animator, "setLaneScale">, scale: number): void {
  for (let i = 0; i < VISUALS.length; i += 1) {
    const visual = VISUALS[i]!;
    if (visual.cls === "enemy" && !visual.boss) animator.setLaneScale(i, scale);
  }
}

/** The registry index for a `meshKind` lane value; a lane not defined is lane 0. */
export function visualIndexForMeshKind(meshKind: number): number {
  return laneIndexForMeshKind(meshKind);
}
