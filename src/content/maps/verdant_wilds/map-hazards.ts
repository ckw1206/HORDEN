/**
 * `content/maps/verdant_wilds/map-hazards` — the map's hazard **super-set**
 * (`11` §5.17's `hazardIds`, `R-13.8`, `07` §6.6). L1.
 *
 * `11` §5.17 declares `hazardIds: HazardId[]` on `MapDef` as *"every hazard
 * authored for this map (super-set of region sets)"*, and its *Must resolve*
 * clause holds that *"a hazard referenced by a region must have a `mapId` equal
 * to that region's map"*. This module is that super-set.
 *
 * **It is assembled from the two hazard records' own exports, never
 * re-authored.** `content/hazards` is the declaration site of all eleven
 * `HazardDef`s (`R-13.8`'s five `lava` patches and six `spikes` clusters), and
 * this module simply collects them. Writing a second copy of any AABB here would
 * be the duplication `AGENTS.md` §1 forbids.
 *
 * **Why a separate module rather than inlining the union in `map.ts`.** Keeping
 * it apart makes the super-set a named, testable artifact: a test asserts that
 * every hazard a region places is in this list, and that this list contains
 * nothing no region places. Both directions matter — an undeclared hazard is a
 * dangling reference, and an unreferenced one is content that no rule places.
 */

import { LAVA_PATCHES, SPIKE_CLUSTERS } from "@/content/hazards";
import type { HazardDef } from "@/content/hazards";

/**
 * `R-13.8`'s full hazard set for `map_verdant_wilds`: the five `lava` patches
 * region 2 places and the six `spikes` clusters region 3 places.
 *
 * Eleven records, and the validator counts both sides — `R-13.8` gives region 1
 * none, so nothing is authored for it.
 */
export const MAP_HAZARD_DEFS: readonly HazardDef[] = [...LAVA_PATCHES, ...SPIKE_CLUSTERS];
