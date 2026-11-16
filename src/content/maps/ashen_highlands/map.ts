/**
 * `content/maps/ashen_highlands/map` — `ASHEN_MAP_DEF`, the second map (`R-26.1`, `07b` §2). L1.
 *
 * Follows `verdant_wilds/map.ts` one to one: the region registry below is the one place a
 * region is registered, and the record list, the lookup and the validator all derive from it.
 */

import { ARENA_EXTENT_MAIN_M } from "@/content/hazards";
import { regionsById } from "../verdant_wilds";
import type { MapDef, RegionDef } from "../verdant_wilds";
import { ASHEN_HAZARD_DEFS, ASHEN_MAP_ID } from "./hazards";
import { regionAshenCaldera } from "./region-ashen-caldera";
import { regionAshenFoothills } from "./region-ashen-foothills";
import { regionCinderThrone } from "./region-cinder-throne";

/** `R-2.3` — half of `ARENA_EXTENT_MAIN`; the map spans its largest region. */
const HALF_MAIN = ARENA_EXTENT_MAIN_M / 2;

/** Each region record with the file that authors it, in `R-26.1`'s order. */
export const ASHEN_REGION_ENTRIES: readonly { readonly def: RegionDef; readonly file: string }[] = [
  { def: regionAshenFoothills, file: "content/maps/ashen_highlands/region-ashen-foothills.ts" },
  { def: regionAshenCaldera, file: "content/maps/ashen_highlands/region-ashen-caldera.ts" },
  { def: regionCinderThrone, file: "content/maps/ashen_highlands/region-cinder-throne.ts" },
];

/** The region records, in `R-26.1`'s order. */
export const ASHEN_REGIONS: readonly RegionDef[] = ASHEN_REGION_ENTRIES.map((e) => e.def);

export const ASHEN_MAP_DEF: MapDef = {
  id: ASHEN_MAP_ID,
  displayName: "Ashen Highlands",
  nameZhHant: "灰燼高地",

  // `R-26.1` — an explicit array: the run's region sequence is gameplay-affecting (`R-16.4`).
  regionOrder: ["region_ashen_foothills", "region_ashen_caldera", "region_cinder_throne"],
  regions: regionsById(ASHEN_REGIONS),

  bounds: { minX: -HALF_MAIN, maxX: HALF_MAIN, minZ: -HALF_MAIN, maxZ: HALF_MAIN },
  startRegionId: "region_ashen_foothills",
  hazards: ASHEN_HAZARD_DEFS,

  // `R-2.10`'s `SPATIAL_HASH_CELL_M`, as `verdant_wilds/map.ts` writes it.
  navGridCellM: 4.0,

  // Presentation only (`07b` §6): low warm sun, rust ambient, close brown-grey fog.
  worldLighting: {
    sunDir: { x: -0.55, y: -0.8, z: -0.3 },
    sunColorHex: "#ffb877",
    ambientColorHex: "#a2665a",
    fogColorHex: "#8f7f78",
    fogNearM: 40,
    fogFarM: 200,
    exposure: 0.95,
  },
  ambientAudioCueId: "amb_ashen_wind",
};
