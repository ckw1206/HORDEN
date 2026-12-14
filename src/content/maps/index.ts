/**
 * `content/maps` — the map registry (`R-26.1`, `07b` §2). L1.
 *
 * A region id names exactly one map, so {@link requireRegion} resolves any region of any map.
 * Adding a map is one new directory plus one entry in {@link MAP_DEFS}. Verdant Wilds is the
 * default (`DEFAULT_MAP_ID`).
 */

import { MAP_DEF } from "./verdant_wilds";
import type { Clearing, MapDef, RegionDef, RegionKey } from "./verdant_wilds";
import { ASHEN_MAP_DEF } from "./ashen_highlands";
import { propObstacles } from "./props";
import { DEFENSE, GATE_DX, GATE_DZ, vigilLayout } from "@/content/defense";

export {
  MAP_PROP_SETS,
  PROP_AUTHORED_CLEAR_M,
  PROP_CLEAR_RADIUS_M,
  PROP_DECOR_CLEAR_M,
  PROP_DECOR_INSTANCES_MAX,
  PROP_DECOR_POINT_CLEAR_M,
  PROP_DECOR_SPREAD_M,
  PROP_OBSTACLE_ID_PREFIX,
  PROP_POINT_CLEAR_M,
  PROP_PROP_CLEAR_M,
  PROP_SOLID_SPREAD_M,
  PROP_SPREAD_M,
  PROP_WALL_CLEAR_M,
  decorPropInstances,
  placeProp,
  propObstacles,
  solidPropInstances,
  validateDecorProps,
  validateSolidProps,
} from "./props";
export type { DecorProp, PropKind, PropPlacement, PropSet, PropSolid, SolidProp } from "./props";

export type { Clearing, MapDef, RegionDef, RegionKey, RegionKind } from "./verdant_wilds";

/** Every playable map, default first (the Camp choice lists them in this order). */
export const MAP_DEFS: readonly MapDef[] = [MAP_DEF, ASHEN_MAP_DEF];

/** `R-26.1` — the map a run plays when it names none. */
export const DEFAULT_MAP_ID: string = MAP_DEF.id;

/** The map with this id, or `undefined`. */
export function mapById(id: string): MapDef | undefined {
  for (let i = 0; i < MAP_DEFS.length; i += 1) {
    if (MAP_DEFS[i]!.id === id) return MAP_DEFS[i];
  }
  return undefined;
}

/** The map with this id; throws a named diagnostic for an unknown one (`AGENTS.md` §4). */
export function requireMap(id: string): MapDef {
  const map = mapById(id);
  if (map === undefined) {
    throw new Error(
      `content/maps: unknown map "${id}" (violates R-26.1) — the maps are [${MAP_DEFS.map((m) => m.id).join(", ")}].`,
    );
  }
  return map;
}

const solidRegions = new WeakMap<RegionDef, RegionDef>();

/**
 * The region as the sim and the renderer play it: the authored record plus one generated
 * obstacle per big prop that stands inside its bounds (`props.ts`, `07` §5.6). Built once per
 * authored record, so the result is a stable identity the solid-set caches key on. A region
 * whose map has no prop set is returned as authored.
 */
function withPropObstacles(region: RegionDef): RegionDef {
  const hit = solidRegions.get(region);
  if (hit !== undefined) return hit;
  const map = mapById(region.mapId);
  const generated = map === undefined ? [] : propObstacles(map, region);
  const built: RegionDef =
    generated.length === 0 ? region : { ...region, obstacles: [...region.obstacles, ...generated] };
  solidRegions.set(region, built);
  return built;
}

/** D-706: the suffix of the key that names a region's Vigil of Solenne arena. */
const VIGIL_SUFFIX = "#vigil";
const vigilRegions = new WeakMap<RegionDef, RegionDef>();
const vigilByKey = new Map<string, RegionDef>();

/**
 * D-706: the key {@link requireRegion} resolves to the Vigil of Solenne arena of `mapId`: its first
 * region with the ground round Solenne and round each lane gate cleared. The record keeps the
 * region's own id, so everything keyed by region id (its name, its ground) reads as before.
 */
export function vigilRegionKey(mapId: string): RegionKey {
  return `${requireMap(mapId).regionOrder[0]!}${VIGIL_SUFFIX}` as RegionKey;
}

/** The cleared copy of `region`: no obstacle or hazard centred inside a clearing. Built once. */
function vigilRegion(region: RegionDef): RegionDef {
  const hit = vigilRegions.get(region);
  if (hit !== undefined) return hit;
  const at = vigilLayout(region.bounds);
  const clearings: Clearing[] = [{ x: at.x, z: at.z, radiusM: DEFENSE.shrineClearM }];
  for (let lane = 0; lane < GATE_DX.length; lane += 1) {
    clearings.push({
      x: at.x + GATE_DX[lane]! * at.gateR,
      z: at.z + GATE_DZ[lane]! * at.gateR,
      radiusM: DEFENSE.gateClearM,
    });
  }
  type Boxed = { readonly aabb: { minX: number; maxX: number; minZ: number; maxZ: number } };
  const open = (o: Boxed): boolean =>
    !inClearing(clearings, (o.aabb.minX + o.aabb.maxX) / 2, (o.aabb.minZ + o.aabb.maxZ) / 2);
  const built: RegionDef = {
    ...region,
    obstacles: region.obstacles.filter(open),
    hazards: region.hazards.filter(open),
    clearings,
  };
  vigilRegions.set(region, built);
  return built;
}

/** D-706: whether `(x, z)` lies inside one of `clearings`. */
export function inClearing(clearings: RegionDef["clearings"], x: number, z: number): boolean {
  if (clearings === undefined) return false;
  for (let i = 0; i < clearings.length; i += 1) {
    const c = clearings[i]!;
    const dx = x - c.x;
    const dz = z - c.z;
    if (dx * dx + dz * dz < c.radiusM * c.radiusM) return true;
  }
  return false;
}

/** The region record for an id, searching every map; `undefined` when none has it. */
export function loadRegion(id: RegionKey): RegionDef | undefined {
  // A sim with no surface loaded asks for an undefined id (R-18.3); that is no region, not a crash.
  if (typeof id === "string" && id.endsWith(VIGIL_SUFFIX)) {
    // Looked up every tick, so the key is resolved once and kept.
    let vigil = vigilByKey.get(id);
    if (vigil === undefined) {
      const base = loadRegion(id.slice(0, -VIGIL_SUFFIX.length) as RegionKey);
      if (base === undefined) return undefined;
      vigil = vigilRegion(base);
      vigilByKey.set(id, vigil);
    }
    return vigil;
  }
  for (let i = 0; i < MAP_DEFS.length; i += 1) {
    const region = MAP_DEFS[i]!.regions.get(id);
    if (region !== undefined) return withPropObstacles(region);
  }
  return undefined;
}

/** The region record for an id; throws a named diagnostic when no map has it. */
export function requireRegion(id: RegionKey): RegionDef {
  const region = loadRegion(id);
  if (region === undefined) {
    throw new Error(`content/maps: region "${id}" is on no map (violates R-26.1).`);
  }
  return region;
}
