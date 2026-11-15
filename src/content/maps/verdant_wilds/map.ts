/**
 * `content/maps/verdant_wilds/map` — `MAP_DEF`, the one map (`07` §2.1, `R-13.1`,
 * `11` §5.17, `10` §3.1). L1.
 *
 * `07` §1.1 fixes the MVP as *"ONE polished map containing THREE connected
 * encounter regions"*, played in Classic mode in a fixed order (`R-13.1`), and
 * `07` §12's traceability rows for `R-1.4`, `R-2.3` and `R-13.1` all name
 * `content/maps/verdant_wilds/map.json` as the owning file. This module is that
 * map's `MapDef`.
 *
 * **Imported, not re-typed** (`AGENTS.md` §1): the arena extent comes from
 * `@/content/hazards` and the region records, their ids and the hazard super-set
 * all come from this module's siblings. The `regionOrder` array is
 * `VERDANT_REGION_ORDER` itself — the declaration site `R-13.1`'s order lives at
 * — rather than a second hand-written list that could drift from it.
 *
 * **Why the map is a `.ts` module and not a `.json` file.** `07` §3.1's authoring
 * decision assumes a JSON layout file, and `10` §7.7's region recipe lists region JSON +
 * generated colliders. The M5 content here is authored as typed TypeScript
 * records instead, and that is a deliberate deviation: `11` §3.1 chooses
 * *"TypeScript types as the single source of truth, plus a hand-written runtime
 * validator per type"*, and every landed content module in this repo
 * (`content/enemies`, `content/bosses`, `content/abilities`) already follows that
 * decision. Authoring this map as JSON would give the tree two content formats
 * and require a JSON→type loader that no other content kind has.
 * The **loader boundary** `07` §3.1 exists to protect is preserved exactly: the
 * gameplay-authoritative numbers live in this module and the GLB never supplies
 * collision (`07` §3.2). `07` §3.1 and `11` §3.1 differ on this point; this module
 * follows `11` §3.1.
 */

import { ARENA_CENTER_M, ARENA_EXTENT_MAIN_M } from "@/content/hazards";
import { MAP_HAZARD_DEFS } from "./map-hazards";
import { regionVerdantOuter } from "./region-verdant-outer";
import { regionVerdantDeep } from "./region-verdant-deep";
import { regionRootheartSanctum } from "./region-rootheart-sanctum";
import type { MapDef, RegionDef, VerdantRegionId } from "./types";
import { VERDANT_REGION_ORDER } from "./types";

/** `R-2.3` — half of `ARENA_EXTENT_MAIN`; the map spans the largest region. */
const HALF_MAIN = ARENA_EXTENT_MAIN_M / 2;

/**
 * The region registry of this map: each region record paired with the file that
 * authors it, in `R-13.1`'s classic order. This table is the one place a region
 * is registered; the record list, the load-time sources and the `MapDef.regions`
 * lookup all derive from it, and the load-time validator and the layout-integrity
 * suite iterate it, so a region added here is validated with no other edit. The
 * enemy-reach suite is not generic: each chokepoint or ramp gets its own case
 * (`07` §3.4).
 *
 * Declaration order here **is** the classic order, which is why it is written as
 * an explicit array rather than derived from the id list: `R-16.4` forbids a
 * gameplay-affecting result depending on iteration order, and the run's region
 * sequence is exactly such a result.
 */
export const REGION_ENTRIES: readonly { readonly def: RegionDef; readonly file: string }[] = [
  { def: regionVerdantOuter, file: "content/maps/verdant_wilds/region-verdant-outer.ts" },
  { def: regionVerdantDeep, file: "content/maps/verdant_wilds/region-verdant-deep.ts" },
  {
    def: regionRootheartSanctum,
    file: "content/maps/verdant_wilds/region-rootheart-sanctum.ts",
  },
];

/** The region records, in `R-13.1`'s classic order. */
export const VERDANT_REGIONS: readonly RegionDef[] = REGION_ENTRIES.map((e) => e.def);

/**
 * Build the `RegionId → RegionDef` lookup `MapDef.regions` carries.
 *
 * Keying by each record's own `id` (never by array position) makes a lookup
 * independent of declaration order (`AGENTS.md` §4, `R-16.4`).
 */
export function regionsById(
  regions: readonly RegionDef[] = VERDANT_REGIONS,
): Map<VerdantRegionId, RegionDef> {
  const byId = new Map<VerdantRegionId, RegionDef>();
  for (const region of regions) {
    byId.set(region.id, region);
  }
  return byId;
}

/**
 * The one MVP map (`R-13.1`, `07` §1.1).
 *
 * `regionOrder` is `VERDANT_REGION_ORDER` — the single declaration site of
 * `R-13.1`'s order — and `regions` is built by {@link regionsById}, so the order
 * and the lookup cannot disagree with the records.
 */
export const MAP_DEF: MapDef = {
  id: "map_verdant_wilds",
  displayName: "Verdant Wilds",
  nameZhHant: "青翠荒野",

  // `R-13.1` — the Classic run order, read from its declaration site.
  regionOrder: VERDANT_REGION_ORDER,
  regions: regionsById(),

  // `R-2.3` — the map spans `ARENA_EXTENT_MAIN`, the largest of its regions.
  bounds: { minX: -HALF_MAIN, maxX: HALF_MAIN, minZ: -HALF_MAIN, maxZ: HALF_MAIN },

  // `R-13.1` — a Classic run begins in region 1.
  startRegionId: "region_verdant_outer",

  // `R-13.8` — the super-set of every hazard the three regions place.
  hazards: MAP_HAZARD_DEFS,

  /**
   * `07` §3.3's static-grid cell size, in metres.
   *
   * `07` §3.3 is explicit that the **static** grid uses *"a grid of the same cell
   * size (`SPATIAL_HASH_CELL_M`, `R-2.10`)"* — the map therefore does **not**
   * declare its own number; it references the rulebook's. `11` §5.17 carries a
   * `navGridCellM` field whose default is 0.5, but `07` §3.3's requirement is that
   * the *static collision* grid matches `SPATIAL_HASH_CELL_M` (4.0), and
   * declaring 0.5 here would contradict it.
   *
   * **This field is therefore the one unresolved point in this module**, and it
   * is reported rather than guessed (`AGENTS.md` §8). The value written below is
   * `R-2.10`'s `SPATIAL_HASH_CELL_M`, because `07` §3.3 names that rule for the
   * static grid and `07` outranks `11` on the world model (`07` §2–3 is
   * this module's spec). `SPATIAL_HASH_CELL_M` itself has its declaration
   * site in `sim/spatial/spatial-hash.ts`, which is L2 and therefore unimportable
   * from L1 (`AGENTS.md` §3), so the number is written once here and flagged: the
   * correct fix is to move it to L0 `core/math` and import it from both sites.
   */
  navGridCellM: 4.0,

  // --- presentation-only (`07` §2.1/§2.3) ---
  worldLighting: {
    sunDir: { x: -0.4, y: -1, z: -0.25 },
    sunColorHex: "#fff4d6",
    ambientColorHex: "#7fa86b",
    fogColorHex: "#b9d3a4",
    fogNearM: 60,
    fogFarM: 260,
    exposure: 1.0,
  },
  ambientAudioCueId: "amb_wilds_day",
};

/** `R-2.3` — the arena centre, re-exported so consumers share one origin constant. */
export { ARENA_CENTER_M };
