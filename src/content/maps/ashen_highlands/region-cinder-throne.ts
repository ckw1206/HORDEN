/**
 * `content/maps/ashen_highlands/region-cinder-throne` — region 3 of `map_ashen_highlands`, the
 * final-boss region (`R-26.1`, `07b` §3.3). L1.
 *
 * | Property | Authored | Owner |
 * |---|---|---|
 * | kind, arena | `final_boss`, `ARENA_EXTENT_BOSS` | `R-1.5`, `R-2.3` |
 * | elevation | 2 rim ledges (top 2.5 m), 2 ramps, centre flat | `R-2.5` |
 * | obstacles | 8 blocking (rim only), 4 step | `R-2.5`, `R-2.7` |
 * | hazards | 6 `spikes` clusters ringing the centre | `R-26.3` |
 * | waves draw from | no waves; the boss summons only | `R-1.5`, `R-12.8` |
 * | gate | `finalboss_rootheart`, unchanged; death is `victory` | `R-13.6`, `R-26.5` |
 * | portal | none | `R-1.4` |
 */

import {
  ARENA_CENTER_M,
  ARENA_EXTENT_BOSS_M,
  ARENA_WALL_HEIGHT_M,
  BOSS_TRIGGER_RADIUS_M,
} from "@/content/hazards";
import type { RegionDef } from "../verdant_wilds";
import { ASHEN_MAP_ID, OBSIDIAN_SPIKES } from "./hazards";
import { blocking, platform, ramp, step } from "./shapes";

const HALF_BOSS = ARENA_EXTENT_BOSS_M / 2;

/** The west rim, where the player enters; `R-13.6` measures the trigger from here. */
const PLAYER_START_X_M = -36;

export const regionCinderThrone: RegionDef = {
  id: "region_cinder_throne",
  displayName: "Cinder Throne",
  nameZhHant: "灰燼王座",
  mapId: ASHEN_MAP_ID,
  regionIndex: 3,
  kind: "final_boss",
  theme: "cinder",

  bounds: { minX: -HALF_BOSS, maxX: HALF_BOSS, minZ: -HALF_BOSS, maxZ: HALF_BOSS },
  floorY: 0,
  wallHeightM: ARENA_WALL_HEIGHT_M,

  elevation: [
    platform("plat_throne_north", -16, 16, 34, 44, 2.5),
    platform("plat_throne_south", -16, 16, -44, -34, 2.5),
    ramp("ramp_throne_north", -4, 4, 26, 34, 2.5, "+z"),
    ramp("ramp_throne_south", -4, 4, -34, -26, 2.5, "-z"),
  ],

  obstacles: [
    blocking("pillar_throne_01", -36, -32, -24, -20, 5.0),
    blocking("pillar_throne_02", 32, 36, -24, -20, 5.0),
    blocking("pillar_throne_03", -36, -32, 20, 24, 5.0),
    blocking("pillar_throne_04", 32, 36, 20, 24, 5.0),
    blocking("buttress_throne_05", -42, -34, -12, -8, 2.0),
    blocking("buttress_throne_06", 34, 42, 8, 12, 2.0),
    blocking("buttress_throne_07", 18, 24, 38, 42, 2.0),
    blocking("buttress_throne_08", -24, -18, -42, -38, 2.0),
    step("slag_throne_01", -12.5, -7.5, 18, 22, 0.4),
    step("slag_throne_02", 7.5, 12.5, -22, -18, 0.4),
    step("slag_throne_03", -26, -22, -6.5, -1.5, 0.3),
    step("slag_throne_04", 22, 26, 1.5, 6.5, 0.3),
  ],

  hazards: OBSIDIAN_SPIKES,

  encounterVolumes: [
    {
      id: "keepin_throne",
      aabb: {
        minX: -HALF_BOSS,
        maxX: HALF_BOSS,
        minY: 0,
        maxY: 8,
        minZ: -HALF_BOSS,
        maxZ: HALF_BOSS,
      },
      role: "keepIn",
    },
    {
      id: "boss_trigger_throne",
      aabb: {
        minX: Math.max(PLAYER_START_X_M - BOSS_TRIGGER_RADIUS_M, -HALF_BOSS),
        maxX: PLAYER_START_X_M + BOSS_TRIGGER_RADIUS_M,
        minY: 0,
        maxY: 8,
        minZ: -BOSS_TRIGGER_RADIUS_M,
        maxZ: BOSS_TRIGGER_RADIUS_M,
      },
      role: "bossTrigger",
    },
  ],

  spawnAnchors: [
    { x: -38, y: 0, z: 0 },
    { x: 38, y: 0, z: 0 },
    { x: 26, y: 0, z: -38 },
    { x: -26, y: 0, z: 38 },
  ],

  portalAnchors: [],

  playerStart: { x: PLAYER_START_X_M, y: 0, z: 0 },

  bossArena: {
    triggerRadiusM: BOSS_TRIGGER_RADIUS_M,
    arenaCenter: { x: ARENA_CENTER_M, y: 0, z: ARENA_CENTER_M },
    hazardSpawners: [],
    addsAllowed: true,
  },

  musicCueId: "music_cinder_throne",
  ambienceCueId: "amb_cinder",
  portalFxId: "fx_portal_none",
};
