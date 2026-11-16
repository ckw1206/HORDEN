/**
 * `content/maps/ashen_highlands/hazards` — the map's hazard placements (`R-26.3`, `07b` §4). L1.
 *
 * Each record copies a Verdant Wilds hazard record and replaces its id, name, map and footprint,
 * so the `R-2.6` damage, interval, element and telegraph shape are inherited, never re-typed
 * (`AGENTS.md` §1).
 */

import { LAVA_PATCHES, SPIKE_CLUSTERS } from "@/content/hazards";
import type { HazardBounds, HazardDef } from "@/content/hazards";

export const ASHEN_MAP_ID = "map_ashen_highlands";

const LAVA_TEMPLATE: HazardDef = LAVA_PATCHES[0]!;

function pit(id: string, displayName: string, aabb: HazardBounds, index: number): HazardDef {
  return {
    ...LAVA_TEMPLATE,
    id,
    displayName,
    mapId: ASHEN_MAP_ID,
    aabb,
    telegraph: { ...LAVA_TEMPLATE.telegraph, vfxId: `vfx_lava_patch_${index}` },
  };
}

const flat = (minX: number, maxX: number, minZ: number, maxZ: number): HazardBounds => ({
  minX,
  maxX,
  minY: 0.0,
  maxY: 0.5,
  minZ,
  maxZ,
});

/** `R-26.3` — region 1: three ember pits. */
export const EMBER_PITS: readonly HazardDef[] = [
  pit("hazard_ember_pit_1", "Ember Pit (west scree)", flat(-46, -36, -24, -14), 1),
  pit("hazard_ember_pit_2", "Ember Pit (north flats)", flat(12, 22, 36, 46), 2),
  pit("hazard_ember_pit_3", "Ember Pit (southern ash)", flat(-16, -6, -58, -48), 3),
];

/** `R-26.3` — region 2: four lava fissures. */
export const LAVA_FISSURES: readonly HazardDef[] = [
  pit("hazard_lava_fissure_1", "Lava Fissure (west crack)", flat(-40, -30, -10, 0), 1),
  pit("hazard_lava_fissure_2", "Lava Fissure (east crack)", flat(28, 38, 6, 16), 2),
  pit("hazard_lava_fissure_3", "Lava Fissure (southern seam)", flat(-6, 6, -24, -16), 3),
  pit("hazard_lava_fissure_4", "Lava Fissure (north-east seam)", flat(44, 54, 36, 46), 4),
];

/** `R-26.3` — region 3: six obsidian spike clusters on the Verdant sanctum's six lanes. */
export const OBSIDIAN_SPIKES: readonly HazardDef[] = SPIKE_CLUSTERS.map((cluster, i) => ({
  ...cluster,
  id: `hazard_obsidian_spikes_${i + 1}`,
  displayName: `Obsidian Spikes ${i + 1}`,
  mapId: ASHEN_MAP_ID,
}));

/** The map's hazard super-set (`11` §5.17's `hazardIds`). */
export const ASHEN_HAZARD_DEFS: readonly HazardDef[] = [
  ...EMBER_PITS,
  ...LAVA_FISSURES,
  ...OBSIDIAN_SPIKES,
];
