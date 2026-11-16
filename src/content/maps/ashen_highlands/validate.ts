/**
 * `content/maps/ashen_highlands/validate` — load-time validation of the map and its regions. L1.
 *
 * The per-region geometry rules are `verdant_wilds/validate`'s and are map-neutral
 * (`R-26.2`); this module adds the checks that name this map: its region order (`R-26.1`),
 * its hazards by region (`R-26.3`) and its enemy columns (`R-26.4`).
 */

import { REGION_WEIGHT_KEYS } from "@/content/keys";
import { validateMapAndRegions } from "../verdant_wilds";
import type { MapDef, RegionContentIssue, RegionSource } from "../verdant_wilds";
import { ASHEN_MAP_DEF, ASHEN_REGION_ENTRIES } from "./map";

const MAP_FILE = "content/maps/ashen_highlands/map.ts";

const ORDER = ASHEN_MAP_DEF.regionOrder;

/** `R-26.3` — the hazard kind and count each region index places. */
const HAZARDS_BY_INDEX: ReadonlyMap<number, { readonly kind: string; readonly count: number }> =
  new Map([
    [1, { kind: "lava", count: 3 }],
    [2, { kind: "lava", count: 4 }],
    [3, { kind: "spikes", count: 6 }],
  ]);

/** Every issue the map and its regions raise; empty when the content is valid. */
export function validateAshenHighlands(
  map: MapDef = ASHEN_MAP_DEF,
  entries: readonly RegionSource[] = ASHEN_REGION_ENTRIES,
): RegionContentIssue[] {
  const issues = validateMapAndRegions(map, entries, {
    mapFile: MAP_FILE,
    orderRuleId: "R-26.1",
    expectedOrder: ORDER,
  });
  for (const { file, def } of entries) {
    const want = HAZARDS_BY_INDEX.get(def.regionIndex);
    if (want === undefined) continue;
    const bad = def.hazards.filter((h) => h.kind !== want.kind || h.mapId !== def.mapId);
    if (def.hazards.length !== want.count || bad.length > 0) {
      issues.push({
        file,
        field: `${def.id}.hazards`,
        ruleId: "R-26.3",
        message: `region "${def.id}" places ${def.hazards.length} hazard(s) (${bad.length} of the wrong kind or map); R-26.3 gives region ${def.regionIndex} ${want.count} "${want.kind}".`,
      });
    }
    if (def.weightColumn !== undefined && !REGION_WEIGHT_KEYS.includes(def.weightColumn)) {
      issues.push({
        file,
        field: `${def.id}.weightColumn`,
        ruleId: "R-26.4",
        message: `region "${def.id}" names weight column "${def.weightColumn}", which is not an R-11.16 column.`,
      });
    }
    if (def.bossArena !== undefined && def.weightColumn !== undefined) {
      issues.push({
        file,
        field: `${def.id}.weightColumn`,
        ruleId: "R-26.4",
        message: `region "${def.id}" is the final-boss region, which runs no waves (R-1.5); a weight column on it would never be read.`,
      });
    }
  }
  return issues;
}

/** Throw a named diagnostic when {@link validateAshenHighlands} finds an issue (`AGENTS.md` §4). */
export function assertValidAshenHighlands(): void {
  const issues = validateAshenHighlands();
  if (issues.length === 0) return;
  const lines = issues.map((i) => `  ${i.file}: "${i.field}" violates ${i.ruleId} — ${i.message}`);
  throw new Error(
    `content/maps/ashen_highlands: ${issues.length} validation failure(s):\n${lines.join("\n")}`,
  );
}
