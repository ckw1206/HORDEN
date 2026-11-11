/**
 * `content/maps/verdant_wilds/region-verdant-deep` — region 2 of
 * `map_verdant_wilds` (`R-13.1`, `07` §7.2). L1.
 *
 * **Every authored value below is `07` §7.2's or an imported rulebook constant.**
 * Row-by-row provenance:
 *
 * | Property | Authored | Owner |
 * |---|---|---|
 * | id, order | `region_verdant_deep`, index 2 | `R-13.1` |
 * | kind | `wave_gate` (Guardian gate) | `R-1.5` |
 * | arena | `ARENA_EXTENT_MAIN` | `R-2.3` |
 * | elevation | 4 platforms, max top 4.5 m, 4 ramps | `07` §4.5, §7.2 |
 * | obstacles | 18 blocking, 10 step | `07` §5.6, §7.2 |
 * | hazards | 5 `lava` patches (Fire) | `R-13.8`, `07` §6.6, §7.2 |
 * | gate | **`guardian_rootbeast`** | `R-1.8`, `R-12` |
 * | portal anchor | 1, spawned on Guardian death | `R-13.4`, `R-1.9` |
 *
 * **Imported, not re-typed** (`AGENTS.md` §1): `ARENA_EXTENT_MAIN_M`,
 * `ARENA_WALL_HEIGHT_M` and — critically — **`LAVA_PATCHES`** from
 * `@/content/hazards`. The five lava patches are **not re-authored here**: they
 * have a declaration site in `content/hazards/lava-patch.ts`, and
 * `R-13.8`'s mapping is expressed by this region *referencing* them. Writing a
 * second copy of their AABBs would be the duplication §1 forbids. The report
 * states this split explicitly.
 *
 * **The rules the geometry satisfies** (enforced by {@link validateRegion}):
 * - `R-2.4` — every AABB lies inside `bounds`.
 * - `R-2.5` — every platform top is `<= MAX_ELEVATION_M`; the 4.5 m overlook is
 *   `07` §4.5's stated max for this region.
 * - `R-13.4` — the portal anchor's nearest spawn anchor is **22.361 m**, above
 *   `PORTAL_MIN_ENEMY_CLEAR_M` (10.0 m).
 * - `R-13.8` / `07` §6.6 — 5 lava patches, each within the 8×8 m–14×14 m bracket,
 *   each off the direct `playerStart → portalAnchor` path. Measured: the nearest
 *   patch corner is **39.8 m** from that segment, so walking straight to the
 *   portal never crosses lava.
 * - `07` §4.4 — every surface is enemy-reachable.
 *
 * **The gate is a reference, not a record.** `R-1.8` names `guardian_rootbeast`,
 * whose record lives in `content/bosses` (M4). This region carries the *id* the
 * gate names; the boss record's own numbers are `06`'s and are not restated here.
 */

import { LAVA_PATCHES } from "@/content/hazards";
import { ARENA_EXTENT_MAIN_M, ARENA_WALL_HEIGHT_M } from "@/content/hazards";
import type { RegionDef } from "./types";

/** `R-2.3` — half of `ARENA_EXTENT_MAIN`; the arena is origin-centred. */
const HALF_MAIN = ARENA_EXTENT_MAIN_M / 2;

export const regionVerdantDeep: RegionDef = {
  id: "region_verdant_deep",
  displayName: "The Deeper Grove",
  nameZhHant: "幽深樹林",
  mapId: "map_verdant_wilds",
  regionIndex: 2,
  kind: "wave_gate",
  theme: "grove",

  bounds: { minX: -HALF_MAIN, maxX: HALF_MAIN, minZ: -HALF_MAIN, maxZ: HALF_MAIN },
  floorY: 0,
  wallHeightM: ARENA_WALL_HEIGHT_M,

  // --- `07` §4.5: 4 platforms, max top 4.5 m, 4 ramps. ---
  elevation: [
    {
      id: "plat_deep_north",
      aabb: { minX: -11.0, maxX: 11.0, minY: 0.0, maxY: 2.5, minZ: 43.0, maxZ: 57.0 },
      isRamp: false,
      enemyReachable: true,
    },
    {
      id: "plat_deep_west",
      aabb: { minX: -59.0, maxX: -45.0, minY: 0.0, maxY: 3.5, minZ: -6.0, maxZ: 14.0 },
      isRamp: false,
      enemyReachable: true,
    },
    {
      id: "plat_deep_east",
      aabb: { minX: 45.0, maxX: 59.0, minY: 0.0, maxY: 3.0, minZ: -18.0, maxZ: 2.0 },
      isRamp: false,
      enemyReachable: true,
    },
    {
      id: "plat_deep_overlook",
      aabb: { minX: -6.0, maxX: 18.0, minY: 0.0, maxY: 4.5, minZ: -58.0, maxZ: -46.0 },
      isRamp: false,
      enemyReachable: true,
    },
    {
      id: "ramp_deep_north",
      aabb: { minX: -4.0, maxX: 4.0, minY: 0.0, maxY: 2.5, minZ: 36.0, maxZ: 44.0 },
      isRamp: true,
      riseAxis: "+z",
      enemyReachable: true,
    },
    {
      id: "ramp_deep_west",
      aabb: { minX: -45.0, maxX: -37.0, minY: 0.0, maxY: 3.5, minZ: 0.0, maxZ: 8.0 },
      isRamp: true,
      riseAxis: "-x",
      enemyReachable: true,
    },
    {
      id: "ramp_deep_east",
      aabb: { minX: 37.0, maxX: 45.0, minY: 0.0, maxY: 3.0, minZ: -12.0, maxZ: -4.0 },
      isRamp: true,
      riseAxis: "+x",
      enemyReachable: true,
    },
    {
      id: "ramp_deep_overlook",
      aabb: { minX: 2.0, maxX: 10.0, minY: 0.0, maxY: 4.5, minZ: -46.0, maxZ: -38.0 },
      isRamp: true,
      riseAxis: "-z",
      enemyReachable: true,
    },
  ],

  // --- `07` §5.6: 18 blocking + 10 step. ---
  obstacles: [
    {
      id: "rock_deep_01",
      aabb: { minX: -24.0, maxX: -16.0, minY: 0.0, maxY: 2.2, minZ: -62.5, maxZ: -57.5 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "rock_deep_02",
      aabb: { minX: 16.0, maxX: 24.0, minY: 0.0, maxY: 2.2, minZ: -62.5, maxZ: -57.5 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "rock_deep_03",
      aabb: { minX: -64.5, maxX: -59.5, minY: 0.0, maxY: 2.2, minZ: 36.0, maxZ: 44.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "rock_deep_04",
      aabb: { minX: 59.5, maxX: 64.5, minY: 0.0, maxY: 2.2, minZ: 42.0, maxZ: 50.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "rock_deep_05",
      aabb: { minX: -11.0, maxX: -5.0, minY: 0.0, maxY: 1.8, minZ: 17.0, maxZ: 23.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "rock_deep_06",
      aabb: { minX: 7.0, maxX: 13.0, minY: 0.0, maxY: 1.8, minZ: 23.0, maxZ: 29.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "rock_deep_07",
      aabb: { minX: -27.0, maxX: -21.0, minY: 0.0, maxY: 1.8, minZ: -11.0, maxZ: -5.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "rock_deep_08",
      aabb: { minX: 21.0, maxX: 27.0, minY: 0.0, maxY: 1.8, minZ: 5.0, maxZ: 11.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "rock_deep_09",
      aabb: { minX: -41.0, maxX: -31.0, minY: 0.0, maxY: 1.5, minZ: -36.0, maxZ: -32.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "rock_deep_10",
      aabb: { minX: 31.0, maxX: 41.0, minY: 0.0, maxY: 1.5, minZ: -32.0, maxZ: -28.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "tree_deep_11",
      aabb: { minX: -17.25, maxX: -14.75, minY: 0.0, maxY: 4.0, minZ: 38.75, maxZ: 41.25 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "tree_deep_12",
      aabb: { minX: 14.75, maxX: 17.25, minY: 0.0, maxY: 4.0, minZ: 44.75, maxZ: 47.25 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "tree_deep_13",
      aabb: { minX: -45.25, maxX: -42.75, minY: 0.0, maxY: 4.0, minZ: -17.25, maxZ: -14.75 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "tree_deep_14",
      aabb: { minX: 42.75, maxX: 45.25, minY: 0.0, maxY: 4.0, minZ: 18.75, maxZ: 21.25 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "ruin_deep_15",
      aabb: { minX: -10.0, maxX: -2.0, minY: 0.0, maxY: 1.3, minZ: -31.5, maxZ: -28.5 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "ruin_deep_16",
      aabb: { minX: 28.5, maxX: 31.5, minY: 0.0, maxY: 1.3, minZ: 32.0, maxZ: 40.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "ruin_deep_17",
      aabb: { minX: -34.0, maxX: -26.0, minY: 0.0, maxY: 1.3, minZ: 20.5, maxZ: 23.5 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "ruin_deep_18",
      aabb: { minX: -1.5, maxX: 1.5, minY: 0.0, maxY: 1.3, minZ: 4.0, maxZ: 12.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "step_deep_01",
      aabb: { minX: -7.0, maxX: -1.0, minY: 0.0, maxY: 0.4, minZ: -46.5, maxZ: -41.5 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_deep_02",
      aabb: { minX: 9.5, maxX: 14.5, minY: 0.0, maxY: 0.4, minZ: -23.0, maxZ: -17.0 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_deep_03",
      aabb: { minX: -31.0, maxX: -25.0, minY: 0.0, maxY: 0.3, minZ: 44.0, maxZ: 48.0 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_deep_04",
      aabb: { minX: 25.0, maxX: 31.0, minY: 0.0, maxY: 0.3, minZ: -54.0, maxZ: -50.0 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_deep_05",
      aabb: { minX: -54.0, maxX: -50.0, minY: 0.0, maxY: 0.35, minZ: 23.0, maxZ: 29.0 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_deep_06",
      aabb: { minX: 50.0, maxX: 54.0, minY: 0.0, maxY: 0.35, minZ: 27.0, maxZ: 33.0 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_deep_07",
      aabb: { minX: -16.5, maxX: -11.5, minY: 0.0, maxY: 0.25, minZ: -20.0, maxZ: -16.0 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_deep_08",
      aabb: { minX: 15.5, maxX: 20.5, minY: 0.0, maxY: 0.25, minZ: 12.0, maxZ: 16.0 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_deep_09",
      aabb: { minX: -42.0, maxX: -38.0, minY: 0.0, maxY: 0.3, minZ: 9.5, maxZ: 14.5 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_deep_10",
      aabb: { minX: 38.0, maxX: 42.0, minY: 0.0, maxY: 0.3, minZ: -26.5, maxZ: -21.5 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
  ],

  // `R-13.8` / `07` §6.6 — the five lava patches, **imported from their
  // declaration site** rather than re-authored. Their AABBs, count and size
  // bracket live in `content/hazards/lava-patch.ts`; this region references them.
  hazards: LAVA_PATCHES,

  encounterVolumes: [
    {
      id: "keepin_deep",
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

  // `R-11.15`'s anchor set for region 2. Note the south-west anchor is NOT at the
  // arena corner: `R-13.4` requires the portal anchor to clear every spawn anchor
  // by `PORTAL_MIN_ENEMY_CLEAR_M`, and the portal sits at (-52, -52), so a corner
  // anchor there would be only 9.899 m away — below the floor. Moving it to
  // (-48, -30) gives 22.361 m. This is the constraint that shaped the layout.
  spawnAnchors: [
    { x: -48, y: 0, z: -30 },
    { x: 45, y: 0, z: -45 },
    { x: -45, y: 0, z: 45 },
    { x: 45, y: 0, z: 45 },
    { x: 0, y: 0, z: -58 },
    { x: 0, y: 0, z: 58 },
    { x: -58, y: 0, z: 0 },
    { x: 58, y: 0, z: 0 },
    { x: -30, y: 0, z: 10 },
    { x: 30, y: 0, z: -10 },
  ],

  // `R-13.4` / `R-1.9`: one anchor, 22.361 m from the nearest spawn anchor. The
  // portal *spawns* on Guardian death (`R-1.8`); this authors only its position.
  portalAnchors: [{ x: -52.0, y: 0, z: -52.0 }],

  playerStart: { x: 0, y: 0, z: 0 },

  // --- presentation-only (`07` §2.3) ---
  musicCueId: "music_verdant_deep",
  ambienceCueId: "amb_grove",
  portalFxId: "fx_portal_verdant",
};
