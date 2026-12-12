/**
 * `content/maps/verdant_wilds/region-verdant-outer` — region 1 of
 * `map_verdant_wilds` (`R-13.1`, `07` §7.1). L1.
 *
 * **Every authored value below is `07` §7.1's or an imported rulebook constant.
 * Nothing here is invented.** Row-by-row provenance:
 *
 * | Property | Authored | Owner |
 * |---|---|---|
 * | id, order | `region_verdant_outer`, index 1 | `R-13.1` |
 * | kind | `wave` (no gate) | `R-1.5` |
 * | arena | `ARENA_EXTENT_MAIN`, `floorY = 0` | `R-2.3`, `R-2.5` |
 * | elevation | 3 platforms, max top 3.0 m, 3 ramps | `07` §4.5, §7.1 |
 * | obstacles | 14 blocking, 8 step | `07` §5.6, §7.1 |
 * | hazards | **none** | `R-13.8`, `07` §6.6 |
 * | portal anchor | 1, `>= PORTAL_MIN_ENEMY_CLEAR_M` from every anchor | `R-13.4` |
 *
 * **Imported, not re-typed** (`AGENTS.md` §1): `ARENA_EXTENT_MAIN_M`,
 * `ARENA_WALL_HEIGHT_M` and `HAZARD_*` come from `@/content/hazards`, which is the
 * L1 declaration site for these world numbers. The only numbers this file
 * **declares** are the region's own authored geometry — the platform and obstacle
 * AABBs, the spawn anchors and the portal anchor — which have no site elsewhere
 * and for which this record is therefore the definition site.
 *
 * **The rules the geometry satisfies** (each enforced by {@link validateRegion}
 * and asserted by test):
 * - `R-2.4` — every AABB lies inside `bounds`; `wallHeightM` is
 *   `ARENA_WALL_HEIGHT_M`.
 * - `R-2.5` — `floorY` is 0; every platform top is `<= MAX_ELEVATION_M`; a
 *   `blocking` obstacle is taller than `MAX_STEP_HEIGHT_M` and a `step` obstacle
 *   is at or below it (`07` §5.1's classifier).
 * - `R-13.4` — the portal anchor's nearest spawn anchor is **29.698 m**, above
 *   `PORTAL_MIN_ENEMY_CLEAR_M` (10.0 m). Measured, not estimated.
 * - `07` §4.4 — every surface is enemy-reachable, so no platform here declares
 *   `enemyReachable: false`.
 *
 * **No hazard is authored, and that is the rule, not an omission.** `R-13.8` gives
 * region 1 *"none"*, and `07` §7.1 states the region's purpose is to *"teach the
 * loop on flat, hazard-free ground"*. The empty array is the authored fact.
 *
 * **Presentation-only fields** (`07` §2.3): `displayName`, `theme`, the music and
 * ambience cues and `portalFxId`. Each is marked as such at its field; none is
 * read by `sim`.
 */

import { ARENA_EXTENT_MAIN_M, ARENA_WALL_HEIGHT_M } from "@/content/hazards";
import type { RegionDef } from "./types";
import { OUTER_RING_ANCHORS, OUTER_RING_OBSTACLES, OUTER_RING_WATER } from "./ring";
import { TERRAIN_VERDANT_OUTER } from "./terrain-outer";

/**
 * `R-2.3` — half of `ARENA_EXTENT_MAIN`. Derived, never a second literal: the
 * arena is centred on the origin, so `bounds` is `±ARENA_EXTENT_MAIN_M / 2` and
 * the 140 appears exactly once in `src/` (in `@/content/hazards`' constants).
 */
const HALF_MAIN = ARENA_EXTENT_MAIN_M / 2;

export const regionVerdantOuter: RegionDef = {
  id: "region_verdant_outer",
  displayName: "The Outer Reaches",
  nameZhHant: "外緣曠野",
  mapId: "map_verdant_wilds",
  regionIndex: 1,
  kind: "wave",
  theme: "forest",

  bounds: { minX: -HALF_MAIN, maxX: HALF_MAIN, minZ: -HALF_MAIN, maxZ: HALF_MAIN },
  // `R-2.5`: the MVP ground plane is always 0.
  floorY: 0,
  terrain: TERRAIN_VERDANT_OUTER,
  water: OUTER_RING_WATER,
  // `R-2.4`: the boundary is a hard wall this tall.
  wallHeightM: ARENA_WALL_HEIGHT_M,

  // --- `07` §4.5: 3 platforms, max top 3.0 m, 3 ramps. ---
  // `07` §4.4 requires each raised surface to be connected by a ramp whose slope
  // is within the walkable limit, so every platform below has a paired ramp
  // abutting its low edge (`ramp_outer_*` meets `plat_outer_*`).
  elevation: [
    {
      id: "plat_outer_north",
      aabb: { minX: -10.0, maxX: 10.0, minY: 0.0, maxY: 1.5, minZ: 39.0, maxZ: 53.0 },
      isRamp: false,
      enemyReachable: true,
    },
    {
      id: "plat_outer_east",
      aabb: { minX: 40.0, maxX: 56.0, minY: 0.0, maxY: 2.4, minZ: -15.0, maxZ: 3.0 },
      isRamp: false,
      enemyReachable: true,
    },
    {
      id: "plat_outer_south",
      aabb: { minX: -25.0, maxX: -3.0, minY: 0.0, maxY: 3.0, minZ: -56.0, maxZ: -44.0 },
      isRamp: false,
      enemyReachable: true,
    },
    {
      id: "ramp_outer_north",
      aabb: { minX: -4.0, maxX: 4.0, minY: 0.0, maxY: 1.5, minZ: 32.0, maxZ: 40.0 },
      isRamp: true,
      riseAxis: "+z",
      enemyReachable: true,
    },
    {
      id: "ramp_outer_east",
      aabb: { minX: 33.0, maxX: 41.0, minY: 0.0, maxY: 2.4, minZ: -10.0, maxZ: -2.0 },
      isRamp: true,
      riseAxis: "+x",
      enemyReachable: true,
    },
    {
      id: "ramp_outer_south",
      aabb: { minX: -18.0, maxX: -10.0, minY: 0.0, maxY: 3.0, minZ: -44.0, maxZ: -36.0 },
      isRamp: true,
      riseAxis: "-z",
      enemyReachable: true,
    },
  ],

  // --- `07` §5.6: 14 blocking + 8 step. ---
  // `07` §5.1's classifier: blocking = taller than MAX_STEP_HEIGHT_M (0.4 m),
  // step = at or below it. The flags follow §5.1's defaults (`true` on blocking,
  // `false` on step), and the validator holds the height and the flags together.
  obstacles: [
    {
      id: "rock_outer_01",
      aabb: { minX: -43.0, maxX: -37.0, minY: 0.0, maxY: 2.0, minZ: -43.0, maxZ: -37.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "rock_outer_02",
      aabb: { minX: 37.0, maxX: 43.0, minY: 0.0, maxY: 2.0, minZ: -43.0, maxZ: -37.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "rock_outer_03",
      aabb: { minX: -43.0, maxX: -37.0, minY: 0.0, maxY: 2.0, minZ: 37.0, maxZ: 43.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "rock_outer_04",
      aabb: { minX: 37.0, maxX: 43.0, minY: 0.0, maxY: 2.0, minZ: 37.0, maxZ: 43.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "rock_outer_05",
      aabb: { minX: -5.0, maxX: 5.0, minY: 0.0, maxY: 1.6, minZ: -57.0, maxZ: -53.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "rock_outer_06",
      aabb: { minX: -5.0, maxX: 5.0, minY: 0.0, maxY: 1.6, minZ: 56.0, maxZ: 60.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "rock_outer_07",
      aabb: { minX: -58.0, maxX: -54.0, minY: 0.0, maxY: 1.6, minZ: -5.0, maxZ: 5.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "rock_outer_08",
      aabb: { minX: 56.0, maxX: 60.0, minY: 0.0, maxY: 1.6, minZ: 9.0, maxZ: 19.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "tree_outer_09",
      aabb: { minX: -23.25, maxX: -20.75, minY: 0.0, maxY: 3.5, minZ: 16.75, maxZ: 19.25 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "tree_outer_10",
      aabb: { minX: 18.75, maxX: 21.25, minY: 0.0, maxY: 3.5, minZ: 24.75, maxZ: 27.25 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "tree_outer_11",
      aabb: { minX: -31.25, maxX: -28.75, minY: 0.0, maxY: 3.5, minZ: -19.25, maxZ: -16.75 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "tree_outer_12",
      aabb: { minX: 26.75, maxX: 29.25, minY: 0.0, maxY: 3.5, minZ: -35.25, maxZ: -32.75 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "ruin_outer_13",
      aabb: { minX: -16.0, maxX: -8.0, minY: 0.0, maxY: 1.2, minZ: 4.5, maxZ: 7.5 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "ruin_outer_14",
      aabb: { minX: 12.5, maxX: 15.5, minY: 0.0, maxY: 1.2, minZ: -18.0, maxZ: -10.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "step_outer_01",
      aabb: { minX: -8.5, maxX: -3.5, minY: 0.0, maxY: 0.4, minZ: -22.5, maxZ: -17.5 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_outer_02",
      aabb: { minX: 5.5, maxX: 10.5, minY: 0.0, maxY: 0.4, minZ: 17.5, maxZ: 22.5 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_outer_03",
      aabb: { minX: -37.0, maxX: -31.0, minY: 0.0, maxY: 0.3, minZ: 6.0, maxZ: 10.0 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_outer_04",
      aabb: { minX: 31.0, maxX: 37.0, minY: 0.0, maxY: 0.3, minZ: 32.0, maxZ: 36.0 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_outer_05",
      aabb: { minX: -48.0, maxX: -44.0, minY: 0.0, maxY: 0.35, minZ: -25.0, maxZ: -19.0 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_outer_06",
      aabb: { minX: 44.0, maxX: 48.0, minY: 0.0, maxY: 0.35, minZ: 23.0, maxZ: 29.0 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_outer_07",
      aabb: { minX: -20.5, maxX: -15.5, minY: 0.0, maxY: 0.25, minZ: 50.0, maxZ: 54.0 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_outer_08",
      aabb: { minX: 19.5, maxX: 24.5, minY: 0.0, maxY: 0.25, minZ: -54.0, maxZ: -50.0 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    ...OUTER_RING_OBSTACLES,
  ],

  // `R-13.8` / `07` §6.6: region 1 places **no** hazard.
  hazards: [],

  encounterVolumes: [
    {
      // `R-2.4`'s keep-in: nothing may leave `bounds`, so the keep-in volume is
      // the arena footprint itself and carries no extra authored number.
      id: "keepin_outer",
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

  // `R-11.15`'s anchor set: eight points spread across the arena so the anchor
  // fallback has a legal candidate in every quadrant. The anchor fallback places
  // an enemy at the anchor without an obstacle test, so each corner anchor sits
  // diagonally outside its corner rock, never inside it.
  spawnAnchors: [
    { x: -46, y: 0, z: -46 },
    { x: 46, y: 0, z: -46 },
    { x: -46, y: 0, z: 46 },
    { x: 46, y: 0, z: 46 },
    { x: 0, y: 0, z: -50 },
    { x: 0, y: 0, z: 50 },
    { x: -50, y: 0, z: 0 },
    { x: 50, y: 0, z: 0 },
    ...OUTER_RING_ANCHORS,
  ],

  // `R-13.4`: exactly one portal anchor for a wave region, 29.698 m from the
  // nearest spawn anchor — above PORTAL_MIN_ENEMY_CLEAR_M (10.0 m).
  portalAnchors: [{ x: 25.0, y: 0, z: -25.0 }],

  // `R-13.5`: the player is placed at the arena centre on entry.
  playerStart: { x: 0, y: 0, z: 0 },

  // --- presentation-only (`07` §2.3) ---
  musicCueId: "music_verdant_outer",
  ambienceCueId: "amb_wilds_day",
  portalFxId: "fx_portal_verdant",
};
