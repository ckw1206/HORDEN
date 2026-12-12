/**
 * `content/maps/ashen_highlands/region-ashen-caldera` — region 2 of `map_ashen_highlands`
 * (`R-26.1`, `07b` §3.2). L1.
 *
 * | Property | Authored | Owner |
 * |---|---|---|
 * | kind, arena | `wave_gate`, `ARENA_EXTENT_MAIN` | `R-1.5`, `R-2.3` |
 * | elevation | 3 rim ledges (tops 3.0, 3.5, 2.5 m), 3 ramps | `R-2.5` |
 * | obstacles | 8 blocking, 4 step | `R-2.5`, `R-2.7` |
 * | hazards | 4 `lava` fissures | `R-26.3` |
 * | waves draw from | the `region3` column | `R-26.4` |
 * | gate | `guardian_rootbeast`, unchanged | `R-1.8`, `R-26.5` |
 */

import { ARENA_EXTENT_MAIN_M, ARENA_WALL_HEIGHT_M } from "@/content/hazards";
import type { RegionDef } from "../verdant_wilds";
import { ASHEN_MAP_ID, LAVA_FISSURES } from "./hazards";
import { blocking, platform, ramp, step } from "./shapes";
import { CALDERA_RING_ANCHORS, CALDERA_RING_OBSTACLES } from "./ring";
import { TERRAIN_ASHEN_CALDERA } from "./terrain-caldera";

const HALF_MAIN = ARENA_EXTENT_MAIN_M / 2;

export const regionAshenCaldera: RegionDef = {
  id: "region_ashen_caldera",
  displayName: "Caldera Rim",
  nameZhHant: "火口邊緣",
  mapId: ASHEN_MAP_ID,
  regionIndex: 2,
  kind: "wave_gate",
  theme: "basalt",
  weightColumn: "region3",

  bounds: { minX: -HALF_MAIN, maxX: HALF_MAIN, minZ: -HALF_MAIN, maxZ: HALF_MAIN },
  floorY: 0,
  terrain: TERRAIN_ASHEN_CALDERA,
  wallHeightM: ARENA_WALL_HEIGHT_M,

  elevation: [
    platform("plat_rim_north", -12, 12, 44, 58, 3.0),
    platform("plat_rim_south", -10, 10, -58, -44, 3.5),
    platform("plat_rim_east", 46, 60, -12, 8, 2.5),
    ramp("ramp_rim_north", -4, 4, 36, 44, 3.0, "+z"),
    ramp("ramp_rim_south", -4, 4, -44, -36, 3.5, "-z"),
    ramp("ramp_rim_east", 38, 46, -8, 0, 2.5, "+x"),
  ],

  obstacles: [
    blocking("spire_caldera_01", -30, -24, 16, 22, 3.5),
    blocking("spire_caldera_02", 24, 30, -22, -16, 3.5),
    blocking("spire_caldera_03", -44, -38, -38, -32, 3.0),
    blocking("spire_caldera_04", 36, 42, 30, 36, 3.0),
    blocking("spire_caldera_05", -56, -50, 20, 28, 4.0),
    blocking("spire_caldera_06", 50, 56, -40, -32, 4.0),
    blocking("spire_caldera_07", -20, -14, -34, -28, 3.0),
    blocking("spire_caldera_08", 14, 20, 24, 30, 3.0),
    step("slag_caldera_01", -16, -12, 4, 8, 0.3),
    step("slag_caldera_02", 12, 16, -8, -4, 0.3),
    step("slag_caldera_03", -50, -46, -14, -10, 0.4),
    step("slag_caldera_04", 22, 26, 44, 48, 0.4),
    ...CALDERA_RING_OBSTACLES,
  ],

  hazards: LAVA_FISSURES,

  encounterVolumes: [
    {
      id: "keepin_caldera",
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

  spawnAnchors: [
    { x: -62, y: 0, z: -20 },
    { x: 62, y: 0, z: -50 },
    { x: -50, y: 0, z: 50 },
    { x: 62, y: 0, z: 30 },
    { x: 0, y: 0, z: -66 },
    { x: 0, y: 0, z: 66 },
    ...CALDERA_RING_ANCHORS,
  ],

  portalAnchors: [{ x: -34, y: 0, z: -50 }],

  playerStart: { x: 0, y: 0, z: 0 },

  musicCueId: "music_ashen_caldera",
  ambienceCueId: "amb_caldera",
  portalFxId: "fx_portal_ashen",
};
