/**
 * `render/scene/lod` — level-of-detail triangle accounting (`13` §7.2, §7.5). L4, headless:
 * lane counts come from the registry's load-time pass and fixed-scenery counts are built
 * from geometry here; nothing touches WebGL.
 *
 * A lane whose body exceeds `LOD_TRIANGLE_THRESHOLD` draws near rows from its full model
 * (body plus outline hull) and far rows from a coarse body with no hull. The bridge picks
 * per row by distance, and caps how many enemy rows may draw the full model in one frame
 * ({@link lodPlan}`.nearCap`), so a frame's worst case is a closed-form sum that
 * {@link worstCaseTriangles} states and the tier's triangle budget bounds, whatever the
 * crowd's layout.
 */

import {
  PRES_GRASS_TUFT_MAX,
  NATURE_PROPS,
  PROP_MODELS,
  natureTriangles,
  buildModelGeometry,
  buildOutlineGeometry,
  outlineWidthM,
  triangleCount,
} from "@/render/models";
import { buildGroundGeometry } from "./ground";
import { createSky } from "./sky";
import {
  ENEMY_INSTANCE_CAPACITY,
  PERF_TIERS,
  PROP_CONFIG,
  lodDistanceM,
  type PerfTierName,
} from "./scene-config";
import { VISUALS } from "./visuals";

/** The triangles one instance of a lane draws, per level. */
export interface LaneTriangles {
  /** Full model: body plus outline hull. */
  readonly near: number;
  /** Coarse model: body only; equal to {@link near} for a lane with no coarse level. */
  readonly far: number;
}

/** What one frame draws that is not an enemy row, at its capacity (`13` §5.5). */
export interface FixedTriangles {
  readonly projectiles: number;
  readonly pickups: number;
  readonly loot: number;
  readonly player: number;
  readonly props: number;
  readonly ground: number;
  readonly sky: number;
}

/** How a tier splits enemy rows between the two levels. */
export interface LodPlan {
  /** Distance from the player beyond which an enemy row draws its coarse level, metres. */
  readonly distanceM: number;
  /** Most enemy rows per frame that may draw the full model; the rest draw the coarse one. */
  readonly nearCap: number;
}

let laneCache: readonly LaneTriangles[] | null = null;
const fixedCache = new Map<PerfTierName, FixedTriangles>();

/** Triangles per instance of every lane, in lane order. */
export function laneTriangles(): readonly LaneTriangles[] {
  if (laneCache !== null) return laneCache;
  const rows: LaneTriangles[] = [];
  for (let i = 0; i < VISUALS.length; i += 1) {
    const visual = VISUALS[i]!;
    // The outline hull is the body's clone with its vertices pushed along the normals
    // (`buildOutlineGeometry`), so where a lane draws a hull it draws a second copy of
    // the body's triangle count. The body and coarse counts come from the registry's
    // load-time pass (`13` §7.5).
    const hullFactor = outlineWidthM(visual.recipe.outline) > 0 ? 2 : 1;
    rows.push({
      near: visual.bodyTriangles * hullFactor,
      far: visual.coarseTriangles,
    });
  }
  laneCache = rows;
  return rows;
}

/** The most triangles one instance draws across the lanes of class `cls`. */
function maxNear(cls: string): number {
  const lanes = laneTriangles();
  let max = 0;
  for (let i = 0; i < VISUALS.length; i += 1) {
    if (VISUALS[i]!.cls === cls) max = Math.max(max, lanes[i]!.near);
  }
  return max;
}

/**
 * Triangles of the static scenery and the non-enemy classes at their capacity. The imported prop
 * sets count the decoration within `tier`'s render distance of the worst player position, because
 * the scene culls decoration to it (`render/scene/nature-props`, `13` §7.5).
 */
export function fixedTriangles(tier: PerfTierName = "high"): FixedTriangles {
  const cached = fixedCache.get(tier);
  if (cached !== undefined) return cached;
  let props = 0;
  const configs = PROP_CONFIG.kinds as Readonly<Record<string, { count: number } | undefined>>;
  for (let i = 0; i < PROP_MODELS.length; i += 1) {
    const recipe = PROP_MODELS[i]!;
    const config = configs[recipe.id];
    if (config === undefined) continue;
    const count =
      recipe.id === "grass_tuft" ? Math.min(config.count, PRES_GRASS_TUFT_MAX) : config.count;
    const body = buildModelGeometry(recipe);
    const width = outlineWidthM(recipe.outline);
    let perInstance = triangleCount(body);
    if (width > 0) {
      const hull = buildOutlineGeometry(body, width);
      perInstance += triangleCount(hull);
      hull.dispose();
    }
    body.dispose();
    props += count * perInstance;
  }
  // The imported sets draw instead of the code-built props; the budget holds for the larger.
  const drawDistanceM = PERF_TIERS[tier].renderDistanceM;
  for (const mapId of Object.keys(NATURE_PROPS)) {
    props = Math.max(props, natureTriangles(mapId, drawDistanceM));
  }
  const groundGeometry = buildGroundGeometry();
  const ground = triangleCount(groundGeometry);
  groundGeometry.dispose();
  const sky = createSky();
  const skyTriangles = triangleCount(sky.geometry);
  sky.geometry.dispose();
  sky.material.dispose();

  // A class's lanes share one cap (`R-11.14`, `13` §5.5), so its worst case is the heaviest
  // lane at the full cap.
  const capacityOf = (cls: string): number =>
    VISUALS.find((visual) => visual.cls === cls)?.capacity ?? 0;
  const fixed: FixedTriangles = {
    projectiles: maxNear("projectile") * capacityOf("projectile"),
    pickups: maxNear("pickup") * capacityOf("pickup"),
    loot: maxNear("loot") * capacityOf("loot"),
    player: maxNear("player") * capacityOf("player"),
    props,
    ground,
    sky: skyTriangles,
  };
  fixedCache.set(tier, fixed);
  return fixed;
}

/** Sum of {@link FixedTriangles}. */
export function fixedTotal(tier: PerfTierName = "high"): number {
  const f = fixedTriangles(tier);
  return f.projectiles + f.pickups + f.loot + f.player + f.props + f.ground + f.sky;
}

/** The heaviest full and coarse enemy instance across the enemy-class lanes. */
function enemyExtremes(): { near: number; far: number } {
  const lanes = laneTriangles();
  let near = 0;
  let far = 0;
  for (let i = 0; i < VISUALS.length; i += 1) {
    if (VISUALS[i]!.cls !== "enemy") continue;
    near = Math.max(near, lanes[i]!.near);
    far = Math.max(far, lanes[i]!.far);
  }
  return { near, far };
}

/**
 * The most triangles a frame can draw when `nearCap` enemy rows draw the full model and the
 * rest of the `ENEMY_INSTANCE_CAPACITY` rows draw the coarse one, every row being the
 * heaviest enemy lane, plus the fixed load.
 */
export function worstCaseTriangles(nearCap: number, tier: PerfTierName = "high"): number {
  const { near, far } = enemyExtremes();
  const nearRows = Math.min(nearCap, ENEMY_INSTANCE_CAPACITY);
  return fixedTotal(tier) + nearRows * near + (ENEMY_INSTANCE_CAPACITY - nearRows) * far;
}

/**
 * The plan of `tier`: the largest `nearCap` whose worst case fits the tier's triangle
 * budget (`13` §7.2), capped at the enemy capacity. `0` when even an all-coarse crowd does
 * not fit.
 */
export function lodPlan(tier: PerfTierName): LodPlan {
  const config = PERF_TIERS[tier];
  let nearCap = ENEMY_INSTANCE_CAPACITY;
  while (nearCap > 0 && worstCaseTriangles(nearCap, tier) > config.triangleBudget) nearCap -= 1;
  return { distanceM: lodDistanceM(config.lodBias), nearCap };
}
