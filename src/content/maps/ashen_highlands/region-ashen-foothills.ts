/**
 * `content/maps/ashen_highlands/region-ashen-foothills` — region 1 of `map_ashen_highlands`
 * (`R-26.1`, `07b` §3.1). L1.
 *
 * | Property | Authored | Owner |
 * |---|---|---|
 * | kind, arena | `wave`, `ARENA_EXTENT_MAIN` | `R-1.5`, `R-2.3` |
 * | elevation | 2 terraces (tops 2.0, 2.5 m), 2 ramps | `R-2.5` |
 * | obstacles | 8 blocking, 4 step | `R-2.5`, `R-2.7` |
 * | hazards | 3 `lava` ember pits | `R-26.3` |
 * | waves draw from | the `region2` column | `R-26.4` |
 * | portal | one anchor, north-west | `R-13.4` |
 */

import { ARENA_EXTENT_MAIN_M, ARENA_WALL_HEIGHT_M } from "@/content/hazards";
import type { RegionDef } from "../verdant_wilds";
import { ASHEN_MAP_ID, EMBER_PITS } from "./hazards";
import { blocking, platform, ramp, step } from "./shapes";
import { FOOTHILLS_RING_ANCHORS, FOOTHILLS_RING_OBSTACLES } from "./ring";
import { TERRAIN_ASHEN_FOOTHILLS } from "./terrain-foothills";

const HALF_MAIN = ARENA_EXTENT_MAIN_M / 2;

export const regionAshenFoothills: RegionDef = {
  id: "region_ashen_foothills",
  displayName: "Cinderfall Foothills",
  nameZhHant: "灰落山麓",
  mapId: ASHEN_MAP_ID,
  regionIndex: 1,
  kind: "wave",
  theme: "ash",
  weightColumn: "region2",

  bounds: { minX: -HALF_MAIN, maxX: HALF_MAIN, minZ: -HALF_MAIN, maxZ: HALF_MAIN },
  floorY: 0,
  terrain: TERRAIN_ASHEN_FOOTHILLS,
  wallHeightM: ARENA_WALL_HEIGHT_M,

  elevation: [
    platform("plat_terrace_east", 34, 50, -8, 10, 2.0),
    platform("plat_terrace_west", -50, -34, -10, 8, 2.5),
    ramp("ramp_terrace_east", 26, 34, -3, 3, 2.0, "+x"),
    ramp("ramp_terrace_west", -34, -26, -2, 4, 2.5, "-x"),
  ],

  obstacles: [
    blocking("basalt_foothills_01", -24, -18, 18, 24, 3.0),
    blocking("basalt_foothills_02", 18, 24, -24, -18, 3.0),
    blocking("basalt_foothills_03", -30, -24, -30, -24, 2.5),
    blocking("basalt_foothills_04", 26, 32, 28, 34, 2.5),
    blocking("basalt_foothills_05", -8, -3, -45, -40, 3.0),
    blocking("basalt_foothills_06", 0, 5, 44, 49, 3.0),
    blocking("basalt_foothills_07", -60, -54, 30, 38, 4.0),
    blocking("basalt_foothills_08", 54, 60, -38, -30, 4.0),
    step("slag_foothills_01", -12, -8, -12, -8, 0.3),
    step("slag_foothills_02", 8, 12, 10, 14, 0.3),
    step("slag_foothills_03", -40, -36, 40, 44, 0.4),
    step("slag_foothills_04", 38, 42, -44, -40, 0.4),
    ...FOOTHILLS_RING_OBSTACLES,
  ],

  hazards: EMBER_PITS,

  encounterVolumes: [
    {
      id: "keepin_foothills",
      aabb: {
        minX: -HALF_MAIN,
        maxX: HALF_MAIN,
        minY: 0,
        maxY: 8,
        minZ: -HALF_MAIN,
        maxZ: HALF_MAIN,
      },
      role: "keepIn",
    },
  ],

  // Every anchor is at least `PORTAL_MIN_ENEMY_CLEAR_M` from the portal anchor (`R-13.4`).
  spawnAnchors: [
    { x: -46, y: 0, z: -46 },
    { x: 46, y: 0, z: -46 },
    { x: -46, y: 0, z: 46 },
    { x: 46, y: 0, z: 46 },
    { x: 0, y: 0, z: -62 },
    { x: 0, y: 0, z: 62 },
    ...FOOTHILLS_RING_ANCHORS,
  ],

  portalAnchors: [{ x: -20, y: 0, z: 34 }],

  playerStart: { x: 0, y: 0, z: 0 },

  musicCueId: "music_ashen_foothills",
  ambienceCueId: "amb_ashfall",
  portalFxId: "fx_portal_ashen",
};
