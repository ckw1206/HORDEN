/**
 * `content/maps` — the map registry (`R-26.1`, `07b` §2). L1.
 *
 * A region id names exactly one map, so {@link requireRegion} resolves any region of any map.
 * Adding a map is one new directory plus one entry in {@link MAP_DEFS}. Verdant Wilds is the
 * default (`DEFAULT_MAP_ID`).
 */

import { MAP_DEF } from "./verdant_wilds";
import type { MapDef, RegionDef, RegionKey } from "./verdant_wilds";
import { ASHEN_MAP_DEF } from "./ashen_highlands";

export type { MapDef, RegionDef, RegionKey, RegionKind } from "./verdant_wilds";

/** Every playable map, default first (the Camp choice lists them in this order). */
export const MAP_DEFS: readonly MapDef[] = [MAP_DEF, ASHEN_MAP_DEF];

/** `R-26.1` — the map a run plays when it names none. */
export const DEFAULT_MAP_ID: string = MAP_DEF.id;

/** The map with this id, or `undefined`. */
export function mapById(id: string): MapDef | undefined {
  for (let i = 0; i < MAP_DEFS.length; i += 1) {
    if (MAP_DEFS[i]!.id === id) return MAP_DEFS[i];
  }
  return undefined;
}

/** The map with this id; throws a named diagnostic for an unknown one (`AGENTS.md` §4). */
export function requireMap(id: string): MapDef {
  const map = mapById(id);
  if (map === undefined) {
    throw new Error(
      `content/maps: unknown map "${id}" (violates R-26.1) — the maps are [${MAP_DEFS.map((m) => m.id).join(", ")}].`,
    );
  }
  return map;
}

/** The region record for an id, searching every map; `undefined` when none has it. */
export function loadRegion(id: RegionKey): RegionDef | undefined {
  for (let i = 0; i < MAP_DEFS.length; i += 1) {
    const region = MAP_DEFS[i]!.regions.get(id);
    if (region !== undefined) return region;
  }
  return undefined;
}

/** The region record for an id; throws a named diagnostic when no map has it. */
export function requireRegion(id: RegionKey): RegionDef {
  const region = loadRegion(id);
  if (region === undefined) {
    throw new Error(`content/maps: region "${id}" is on no map (violates R-26.1).`);
  }
  return region;
}
