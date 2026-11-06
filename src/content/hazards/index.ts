/**
 * `content/hazards` — the `HazardDef` catalogue barrel (`07` §6, `10` §3.1's
 * `content/hazards`, L1).
 *
 * This module's public exports are **`HazardDef`** and
 * **`HAZARD_KINDS`** (`10` §4.1: the barrel is the surface). It re-exports the record type, its `R-2.6` kind union and
 * runtime list, the rulebook constants the records cite, the load-time validator,
 * and the loaded catalogue — plus the one `id → HazardDef` lookup, which is the
 * "registry" half of `AGENTS.md` §3's *behaviour is data-driven and registry-keyed*.
 *
 * **Adding a hazard is a data-only change** (`10` §7.7 steps 4–5,
 * charter §2.4): one new record file, one import and one array element here, plus
 * — only for a *new kind* — one tick module and one registry line in
 * `sim/world/hazards/`. Nothing in `sim` branches on a `HazardDef.id`.
 *
 * **Barrel discipline** (`10` §4.1): re-exports by name only, never `export *`,
 * and no logic beyond the catalogue assembly and its keyed lookup.
 */

import type { HazardDef, HazardKind } from "./types";
import type { HazardSource } from "./validate";
import { LAVA_PATCHES } from "./lava-patch";
import { SPIKE_CLUSTERS } from "./spike-cluster";

export type { HazardDef, HazardKind, HazardBounds, HazardTelegraphDef } from "./types";

export { HAZARD_KINDS } from "./types";

export {
  HAZARD_LAVA_TICK_DAMAGE,
  HAZARD_LAVA_TICK_INTERVAL_S,
  HAZARD_SPIKE_TICK_DAMAGE,
  HAZARD_SPIKE_TICK_INTERVAL_S,
  ARENA_EXTENT_MAIN_M,
  ARENA_EXTENT_BOSS_M,
  ARENA_CENTER_M,
  ARENA_WALL_HEIGHT_M,
  MAX_ELEVATION_M,
  MAX_STEP_HEIGHT_M,
  JUMP_APEX_HEIGHT_M,
  PORTAL_MIN_ENEMY_CLEAR_M,
  BOSS_TRIGGER_RADIUS_M,
  PORTAL_ACTIVATION_RADIUS_M,
  PLAYER_DEATH_LOCKOUT_S,
} from "./constants";

export { validateHazard, validateHazardCatalog, assertValidHazardCatalog } from "./validate";
export type { HazardContentIssue, HazardSource } from "./validate";

// The individual records, so a consumer (or a test) can name a def directly.
export { lavaPatch1, lavaPatch2, lavaPatch3, lavaPatch4, lavaPatch5 } from "./lava-patch";
export {
  spikeCluster1,
  spikeCluster2,
  spikeCluster3,
  spikeCluster4,
  spikeCluster5,
  spikeCluster6,
} from "./spike-cluster";

// `R-13.8`'s per-kind collections. Exported because the region records reference
// them **by collection** rather than by re-authoring the individual AABBs:
// `region_verdant_deep.hazards` is `LAVA_PATCHES` and
// `region_rootheart_sanctum.hazards` is `SPIKE_CLUSTERS`, so the region-to-hazard
// mapping is expressed once, at the hazard records' own declaration site
// (`AGENTS.md` §1). Without these two exports the regions would have to restate
// eleven AABBs, which is exactly the duplication the rule forbids.
export { LAVA_PATCHES } from "./lava-patch";
export { SPIKE_CLUSTERS } from "./spike-cluster";

/**
 * Every authored hazard record, in declaration order — `R-13.8`'s eleven: the
 * five `lava` patches region 2 places and the six `spikes` clusters region 3
 * places. `R-13.8` places no hazard in region 1, so none is authored for it.
 *
 * The counts are **measured over this array by the catalogue validator and by
 * test**, not trusted from this comment; a record added or removed without the
 * rule changing fails the check rather than passing silently.
 */
export const HAZARD_DEFS: readonly HazardDef[] = [...LAVA_PATCHES, ...SPIKE_CLUSTERS];

/**
 * `HazardKind` → the file that authors records of that kind (`AGENTS.md` §3:
 * *"behaviour is data-driven and registry-keyed"*; `10` §9 NS-1 forbids branching
 * on a content `kind` outside its registry).
 *
 * This is a **lookup table, not a branch**: an `if`/ternary on `def.kind` here
 * would be a discriminator branch in a file that does not own `HazardKind`, which
 * is exactly what NS-1 exists to catch. Adding a hazard kind is a new record file
 * plus one entry in this map — never an edit to a conditional.
 */
const KIND_SOURCE_FILE: Readonly<Record<HazardKind, string>> = {
  lava: "content/hazards/lava-patch.ts",
  spikes: "content/hazards/spike-cluster.ts",
};

/**
 * The authored catalogue paired with its file paths, for load-time diagnostics
 * (`AGENTS.md` §4: a validation failure names the content file).
 *
 * The path is derived from the record's own kind rather than from its position,
 * so a record moved between files still reports the file that owns it.
 */
export const HAZARD_SOURCES: readonly HazardSource[] = HAZARD_DEFS.map((def) => ({
  file: KIND_SOURCE_FILE[def.kind],
  def,
}));

/**
 * Build the `id → HazardDef` map the content registry stores.
 *
 * Keying by the record's own `id` (never by array position) is what makes a
 * lookup independent of iteration order (`AGENTS.md` §4, `R-16.4`).
 */
export function hazardDefsById(defs: readonly HazardDef[] = HAZARD_DEFS): Map<string, HazardDef> {
  const byId = new Map<string, HazardDef>();
  for (const def of defs) {
    byId.set(def.id, def);
  }
  return byId;
}
