/**
 * `render/scene/material-binding` — which registry material each scene surface draws with
 * (`09` §10.13). L4, headless, data only. The materials themselves live in `render/materials`;
 * this file is the one place the run renderer picks them by id.
 */

import type { RegionKey } from "@/content/maps/verdant_wilds";
import type { MaterialId } from "@/render/materials";
import type { LaneClass } from "@/render/models";

/** The material of every actor lane, by lane class. All lanes of a class share it. */
export const LANE_MATERIAL: Readonly<Record<LaneClass, MaterialId>> = {
  player: "creature.player",
  enemy: "creature.enemy",
  projectile: "vfx.projectile",
  pickup: "pickup.orb",
  loot: "pickup.orb",
};

/** The floor material of each region (`09` §10.9: one ground look per region). */
export const REGION_TERRAIN: Readonly<Record<RegionKey, MaterialId>> = {
  region_verdant_outer: "terrain.meadow",
  region_verdant_deep: "terrain.grove",
  region_rootheart_sanctum: "terrain.sanctum",
  region_ashen_foothills: "terrain.ashfield",
  region_ashen_caldera: "terrain.basalt",
  region_cinder_throne: "terrain.cinder",
};

/** The material of the region's box set (platforms, ramps, obstacles, walls) and portal. */
export const WORLD_MATERIAL: MaterialId = "world.obstacle";

/** The material of the scattered props (trees, rocks, tufts, flowers). */
export const PROP_MATERIAL: MaterialId = "world.prop";
