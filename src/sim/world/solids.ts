/**
 * `sim/world/solids` — the region's solid set for every mover that needs the authored
 * geometry (`07` §3.2: platforms ∪ obstacles), and the obstacles-only set enemies walk against
 * (`07` §4.4). Built once per region record and cached by record identity; the cache holds
 * only a value derived from immutable content, never run state.
 *
 * A ramp rises toward the face its `PlatformDef.riseAxis` names (`07` §4.4), the same field
 * `sampleGroundHeight` reads, so the player's footing and the ground height agree. A ramp
 * with no `riseAxis` (a hand-built fixture; the region validator rejects one in content)
 * keeps the direction `buildSolidSet` infers.
 */

import type { GroundSurface } from "./ground";
import { StaticSet, type StaticBounds, type StaticVolume } from "./static";
import { buildSolidSet, type SolidBox, type SolidSet } from "./sweep";

type SolidPlatforms = Parameters<typeof buildSolidSet>[1];
type Obstacles = Parameters<typeof buildSolidSet>[2];

/** The direction a ramp's top climbs toward (`PlatformDef.riseAxis`). */
type RiseAxis = "+x" | "-x" | "+z" | "-z";

type Platforms = readonly (SolidPlatforms[number] & { readonly riseAxis?: RiseAxis | undefined })[];

export interface RegionGeometry {
  readonly floorY: number;
  readonly elevation: Platforms;
  readonly obstacles: Obstacles;
}

const cache = new WeakMap<object, SolidSet>();

/** The box with its rise taken from `axis`. */
function withRise(box: SolidBox, axis: RiseAxis): SolidBox {
  return { ...box, riseAlongX: axis === "+x" || axis === "-x", riseSign: axis[0] === "+" ? 1 : -1 };
}

/** The solid set of `region`, built on first use. */
export function solidsFor(region: RegionGeometry): SolidSet {
  const hit = cache.get(region);
  if (hit !== undefined) return hit;
  const base = buildSolidSet(region.floorY, region.elevation, region.obstacles);
  // `buildSolidSet` lists the platforms first, in order, so box `i` is platform `i`.
  const boxes = base.boxes.slice();
  for (let i = 0; i < region.elevation.length; i += 1) {
    const platform = region.elevation[i]!;
    if (platform.isRamp && platform.riseAxis !== undefined) {
      boxes[i] = withRise(boxes[i]!, platform.riseAxis);
    }
  }
  const built: SolidSet = { floorY: base.floorY, boxes };
  cache.set(region, built);
  return built;
}

const enemyCache = new WeakMap<object, SolidSet>();
const NO_PLATFORMS: Platforms = [];

/**
 * The solids an enemy walks against: the region's obstacles only. Platforms and ramps are
 * walkable surfaces an enemy crosses (`07` §4.4: every walkable surface is enemy-reachable),
 * so they never block one; built once per region record.
 */
export function enemySolidsFor(region: RegionGeometry): SolidSet {
  const hit = enemyCache.get(region);
  if (hit !== undefined) return hit;
  const built = buildSolidSet(region.floorY, NO_PLATFORMS, region.obstacles);
  enemyCache.set(region, built);
  return built;
}

/** What `staticSetFor` reads of a region: the obstacle volumes with their blocking flags. */
export interface StaticRegionGeometry {
  readonly bounds: StaticBounds;
  readonly wallHeightM: number;
  readonly obstacles: readonly {
    readonly aabb: StaticBounds & { readonly minY: number; readonly maxY: number };
    readonly blocksLineOfSight: boolean;
    readonly blocksProjectiles: boolean;
  }[];
}

const staticCache = new WeakMap<object, StaticSet>();

/**
 * The region's static grid over its obstacles (`07` §3.3), built once per region record. It
 * holds no platforms or ramps, so a flag-filtered query over it sees them as open space.
 */
export function staticSetFor(region: StaticRegionGeometry): StaticSet {
  const hit = staticCache.get(region);
  if (hit !== undefined) return hit;
  const volumes: StaticVolume[] = region.obstacles.map((o) => ({
    ...o.aabb,
    blocksLineOfSight: o.blocksLineOfSight,
    blocksProjectiles: o.blocksProjectiles,
  }));
  const built = new StaticSet(region.bounds, region.wallHeightM, volumes);
  staticCache.set(region, built);
  return built;
}

const groundCache = new WeakMap<object, GroundSurface>();

/** The walkable surface (platforms and ramps over `floorY`) of `region`, built on first use. */
export function groundFor(region: RegionGeometry): GroundSurface {
  const hit = groundCache.get(region);
  if (hit !== undefined) return hit;
  const built: GroundSurface = {
    floorY: region.floorY,
    elevation: region.elevation.map((p) => ({
      ...p.aabb,
      isRamp: p.isRamp,
      riseAxis: p.riseAxis,
    })),
  };
  groundCache.set(region, built);
  return built;
}
