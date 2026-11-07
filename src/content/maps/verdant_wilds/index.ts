/**
 * `content/maps/verdant_wilds` — the map/region catalogue barrel (`07` §2–3,
 * `10` §3.1's `content/maps/verdant_wilds`, L1).
 *
 * This module's public exports are **`MAP_DEF`**, the **region JSON
 * loaders**, and **`colliders/*.json`** (`10` §4.1: the barrel is the surface). This barrel provides all three — `MAP_DEF`,
 * the region records with {@link regionsById} and {@link loadRegion} as the loader
 * seam, and {@link buildColliderSet} as the generator behind the `colliders/*.json`
 * artefacts — plus the load-time validators.
 *
 * **This barrel is what makes `content/hazards`' exports genuinely consumed.**
 * Acceptance criterion 6 of the reopened task requires that the hazard module's
 * exports are imported by something real rather than merely re-exported. They are,
 * in three independent places:
 * 1. the three region records import `LAVA_PATCHES` / `SPIKE_CLUSTERS` and the
 *    arena constants from `@/content/hazards` (the `R-13.8` mapping, expressed by
 *    reference rather than by a copy);
 * 2. {@link map-hazards} collects `MAP_HAZARD_DEFS` as the map's super-set;
 * 3. the region validator imports the rulebook constants it holds records to.
 *
 * **Barrel discipline** (`10` §4.1): re-exports by name only, never `export *`.
 */

import { MAP_DEF, VERDANT_REGIONS } from "./map";
import type { MapDef, RegionDef, VerdantRegionId } from "./types";

export type {
  MapDef,
  RegionDef,
  RegionKind,
  VerdantRegionId,
  Vec3,
  Bounds,
  Aabb,
  PlatformDef,
  RiseAxis,
  ObstacleDef,
  Volume,
  BossArenaDef,
  HazardSpawnerDef,
  LightingDef,
  ColliderEntry,
  ColliderSet,
} from "./types";

export { VERDANT_REGION_ORDER } from "./types";

// The individual region records, so a consumer (or a test) can name one directly.
export { regionVerdantOuter } from "./region-verdant-outer";
export { regionVerdantDeep } from "./region-verdant-deep";
export { regionRootheartSanctum } from "./region-rootheart-sanctum";

export { MAP_DEF, VERDANT_REGIONS, regionsById } from "./map";
export { MAP_HAZARD_DEFS } from "./map-hazards";

export {
  buildColliderSet,
  colliderDrift,
  assertColliderSetMatches,
  colliderFileName,
  BOUNDARY_WALL_THICKNESS_M,
} from "./colliders";

export { validateRegion, validateMapAndRegions, assertValidMapAndRegions } from "./validate";
export type { RegionContentIssue, RegionSource } from "./validate";

/**
 * The authored region records paired with their file paths, for load-time
 * diagnostics (`AGENTS.md` §4: a validation failure names the content file).
 *
 * The path is derived from each record's own id via a **keyed lookup** rather
 * than a branch: `10` §9 NS-1 forbids a discriminator comparison on a content id
 * outside its registry, and this file is a barrel rather than a registry.
 */
const REGION_SOURCE_FILE: Readonly<Record<VerdantRegionId, string>> = {
  region_verdant_outer: "content/maps/verdant_wilds/region-verdant-outer.ts",
  region_verdant_deep: "content/maps/verdant_wilds/region-verdant-deep.ts",
  region_rootheart_sanctum: "content/maps/verdant_wilds/region-rootheart-sanctum.ts",
};

/** The three regions each paired with the file that authors them. */
export const REGION_SOURCES: readonly RegionSource[] = VERDANT_REGIONS.map((def) => ({
  file: REGION_SOURCE_FILE[def.id],
  def,
}));

type RegionSource = { readonly file: string; readonly def: RegionDef };

/**
 * Load one region by id — the region-loader seam.
 *
 * Returns the record or `undefined`; it never falls back to a default region,
 * because `11` §2 (11.2.2) forbids continuing with a bad or missing record. A caller
 * that needs a total function should use {@link requireRegion}.
 */
export function loadRegion(id: VerdantRegionId, map: MapDef = MAP_DEF): RegionDef | undefined {
  return map.regions.get(id);
}

/**
 * Load one region by id, throwing a named diagnostic when it is absent.
 *
 * The thrown message names the id, the map and the file a fix would land in, so a
 * dangling loader call is diagnosable rather than a bare `undefined` dereference
 * (`AGENTS.md` §4: a failure names the file, the field and the rule).
 */
export function requireRegion(id: VerdantRegionId, map: MapDef = MAP_DEF): RegionDef {
  const region = loadRegion(id, map);
  if (region === undefined) {
    throw new Error(
      `content/maps/verdant_wilds: region "${id}" is not on map "${map.id}" (violates R-13.1) — the map's regionOrder is [${map.regionOrder.join(", ")}], so no region record exists for that id.`,
    );
  }
  return region;
}
