/**
 * `content/maps/verdant_wilds/region-rootheart-sanctum` — region 3 of
 * `map_verdant_wilds`, the final-boss region (`R-13.1`, `07` §7.3). L1.
 *
 * **Every authored value below is `07` §7.3's or an imported rulebook constant.**
 * Row-by-row provenance:
 *
 * | Property | Authored | Owner |
 * |---|---|---|
 * | id, order | `region_rootheart_sanctum`, index 3 | `R-13.1` |
 * | kind | `final_boss` (no waves) | `R-1.5` |
 * | arena | `ARENA_EXTENT_BOSS` = 90 × 90 m | `R-2.3` |
 * | elevation | 2 **rim** platforms, max top 3.0 m, 2 ramps, centre flat | `07` §4.5, §7.3 |
 * | obstacles | 8 blocking, 4 step (**rim only**) | `07` §5.6, §7.3 |
 * | hazards | 6 `spikes` clusters (Physical), ringing the centre | `R-13.8`, `07` §6.6 |
 * | gate | **`finalboss_rootheart`** — death sets outcome `victory` | `R-1.8`, `R-13.6` |
 * | trigger | awakens at `BOSS_TRIGGER_RADIUS_M` from `playerStart` | `R-13.6` |
 * | portal | **none** — this is the last region | `R-1.4` |
 *
 * **Imported, not re-typed** (`AGENTS.md` §1): `ARENA_EXTENT_BOSS_M`,
 * `ARENA_WALL_HEIGHT_M`, `BOSS_TRIGGER_RADIUS_M`, `ARENA_CENTER_M` and —
 * critically — **`SPIKE_CLUSTERS`** from `@/content/hazards`. Like region 2's lava
 * patches, the six spike clusters are **referenced from their declaration site**,
 * never re-authored. The report states this split.
 *
 * **The rules the geometry satisfies** (enforced by {@link validateRegion}):
 * - `R-1.4` — **no portal.** `portalAnchors` is empty, and the validator *rejects*
 *   a non-empty list on a `final_boss` region (both directions of the rule).
 * - `R-2.3`/`R-2.4` — every AABB is inside the 90 × 90 arena.
 * - `R-2.5` — the two rim tops are 3.0 m (`07` §4.5's stated max for this region)
 *   and the centre is left flat, so the ring of platforms is clear of the middle.
 * - `R-13.6` — `bossArena.triggerRadiusM` is `BOSS_TRIGGER_RADIUS_M`, imported.
 * - `R-13.8` / `07` §6.6 — 6 spike clusters ringing the centre. Measured: their
 *   centres are the six 60°-spaced points of a 24 m ring, so six evenly spaced
 *   lanes reach the boss.
 * - `07` §7.3 *"rim only"* — every obstacle is a rim or corner element; none
 *   occupies the arena centre, which must stay flat for the boss fight.
 */

import {
  ARENA_CENTER_M,
  ARENA_EXTENT_BOSS_M,
  ARENA_WALL_HEIGHT_M,
  BOSS_TRIGGER_RADIUS_M,
  SPIKE_CLUSTERS,
} from "@/content/hazards";
import { TERRAIN_ROOTHEART_SANCTUM } from "./terrain-sanctum";
import type { RegionDef } from "./types";

/** `R-2.3` — half of `ARENA_EXTENT_BOSS`; the arena is origin-centred. */
const HALF_BOSS = ARENA_EXTENT_BOSS_M / 2;

/** The west rim, where the player enters (`R-13.5`) and from where `R-13.6` measures. */
const PLAYER_START_X_M = -36;

export const regionRootheartSanctum: RegionDef = {
  id: "region_rootheart_sanctum",
  displayName: "Rootheart Sanctum",
  nameZhHant: "根心聖所",
  mapId: "map_verdant_wilds",
  regionIndex: 3,
  kind: "final_boss",
  theme: "sanctum",

  bounds: { minX: -HALF_BOSS, maxX: HALF_BOSS, minZ: -HALF_BOSS, maxZ: HALF_BOSS },
  floorY: 0,
  wallHeightM: ARENA_WALL_HEIGHT_M,
  // A bowl: flat to 30 m from the centre, hills toward the corners (`24-terrain-maps.md`).
  terrain: TERRAIN_ROOTHEART_SANCTUM,

  // --- `07` §4.5 / §7.3: 2 rim platforms, max top 3.0 m, 2 ramps. ---
  // Both platforms are at the north and south rim, leaving the arena centre flat
  // (`07` §7.3: *"boss arena kept flat-centred, rim ledges only"*).
  elevation: [
    {
      id: "plat_rim_north",
      aabb: { minX: -13.0, maxX: 13.0, minY: 0.0, maxY: 3.0, minZ: 33.0, maxZ: 43.0 },
      isRamp: false,
      enemyReachable: true,
    },
    {
      id: "plat_rim_south",
      aabb: { minX: -13.0, maxX: 13.0, minY: 0.0, maxY: 3.0, minZ: -43.0, maxZ: -33.0 },
      isRamp: false,
      enemyReachable: true,
    },
    {
      id: "ramp_rim_north",
      aabb: { minX: -4.0, maxX: 4.0, minY: 0.0, maxY: 3.0, minZ: 24.0, maxZ: 34.0 },
      isRamp: true,
      riseAxis: "+z",
      enemyReachable: true,
    },
    {
      id: "ramp_rim_south",
      aabb: { minX: -4.0, maxX: 4.0, minY: 0.0, maxY: 3.0, minZ: -34.0, maxZ: -24.0 },
      isRamp: true,
      riseAxis: "-z",
      enemyReachable: true,
    },
  ],

  // --- `07` §5.6 / §7.3: 8 blocking + 4 step, rim only. ---
  // Four corner pillars (the arena's frame) and four mid-rim root walls, all
  // clear of the flat centre the boss fight needs.
  obstacles: [
    {
      id: "pillar_sanctum_01",
      aabb: { minX: -32.0, maxX: -28.0, minY: 0.0, maxY: 5.0, minZ: -32.0, maxZ: -28.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "pillar_sanctum_02",
      aabb: { minX: 28.0, maxX: 32.0, minY: 0.0, maxY: 5.0, minZ: -32.0, maxZ: -28.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "pillar_sanctum_03",
      aabb: { minX: -32.0, maxX: -28.0, minY: 0.0, maxY: 5.0, minZ: 28.0, maxZ: 32.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "pillar_sanctum_04",
      aabb: { minX: 28.0, maxX: 32.0, minY: 0.0, maxY: 5.0, minZ: 28.0, maxZ: 32.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "root_sanctum_05",
      aabb: { minX: -42.0, maxX: -34.0, minY: 0.0, maxY: 2.0, minZ: 4.0, maxZ: 8.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "root_sanctum_06",
      aabb: { minX: 34.0, maxX: 42.0, minY: 0.0, maxY: 2.0, minZ: -8.0, maxZ: -4.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "root_sanctum_07",
      aabb: { minX: -8.0, maxX: -4.0, minY: 0.0, maxY: 2.0, minZ: 39.0, maxZ: 45.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "root_sanctum_08",
      aabb: { minX: 4.0, maxX: 8.0, minY: 0.0, maxY: 2.0, minZ: -45.0, maxZ: -39.0 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    },
    {
      id: "step_sanctum_01",
      aabb: { minX: -12.5, maxX: -7.5, minY: 0.0, maxY: 0.4, minZ: 18.0, maxZ: 22.0 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_sanctum_02",
      aabb: { minX: 7.5, maxX: 12.5, minY: 0.0, maxY: 0.4, minZ: -22.0, maxZ: -18.0 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_sanctum_03",
      aabb: { minX: -26.0, maxX: -22.0, minY: 0.0, maxY: 0.3, minZ: -6.5, maxZ: -1.5 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
    {
      id: "step_sanctum_04",
      aabb: { minX: 22.0, maxX: 26.0, minY: 0.0, maxY: 0.3, minZ: 1.5, maxZ: 6.5 },
      blocksLineOfSight: false,
      blocksProjectiles: false,
      blocksMovement: false,
    },
  ],

  // `R-13.8` / `07` §6.6 — the six spike clusters, **imported from their
  // declaration site** rather than re-authored.
  hazards: SPIKE_CLUSTERS,

  encounterVolumes: [
    {
      // `R-13.6`: the trigger is a radius about `playerStart`, so the volume is
      // the arena footprint. The *rule's* number is `BOSS_TRIGGER_RADIUS_M`, read
      // from `bossArena.triggerRadiusM` below — it is not re-derived here.
      id: "keepin_sanctum",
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
      // `R-13.6`'s trigger region: a box circumscribing the trigger sphere about
      // `playerStart`, clipped to the arena, so the sim can bucket it in the static grid
      // (`07` §3.3) without a sphere broad phase. Its half-extent is the imported radius.
      id: "boss_trigger_sanctum",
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

  // `R-11.15`'s anchor set: the four cardinal rim points, clear of the spikes'
  // ring (24 m) and of the flat centre the boss occupies.
  spawnAnchors: [
    { x: -15, y: 0, z: -38 },
    { x: 15, y: 0, z: 38 },
    { x: -38, y: 0, z: 0 },
    { x: 38, y: 0, z: 0 },
  ],

  // `R-1.4`: region 3 is the final region, so it has **no portal**. The validator
  // rejects a non-empty list here — this empty array is the rule, and the test
  // exercises the negative direction.
  portalAnchors: [],

  // `R-13.6` measures the trigger from here, so the player enters on the west rim (on the
  // lane between two spike clusters, 36 m from `arenaCenter`) and passes the radius on the way
  // to the centre. A start on the centre itself would never be left by walking to it.
  playerStart: { x: PLAYER_START_X_M, y: 0, z: 0 },

  // `R-12.8` / `R-13.6` — the boss arena. `triggerRadiusM` is the imported
  // `BOSS_TRIGGER_RADIUS_M`, so the rulebook's 25.0 m appears once in `src/`.
  bossArena: {
    triggerRadiusM: BOSS_TRIGGER_RADIUS_M,
    arenaCenter: { x: ARENA_CENTER_M, y: 0, z: ARENA_CENTER_M },
    // See `BossArenaDef.hazardSpawners` in `./types` for why this is empty: the
    // MVP's two mechanics are boss-owned (`06`, `R-12.8`) and their numbers
    // already live in `content/bosses/constants.ts`. Re-authoring them here would
    // duplicate values that have a declaration site (`AGENTS.md` §1).
    hazardSpawners: [],
    // `R-12.12` / `07` §7.3: the final boss raises `bossRift` adds.
    addsAllowed: true,
  },

  // --- presentation-only (`07` §2.3) ---
  musicCueId: "music_rootheart_sanctum",
  ambienceCueId: "amb_sanctum",
  portalFxId: "fx_portal_none",
};
