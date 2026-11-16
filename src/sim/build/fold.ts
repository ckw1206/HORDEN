/**
 * `sim/build/fold` — the permanent-build fold (`R-22.8`, `R-23.15`): the stat lines of the
 * equipped gear (and, from branch B5, the allocated tree nodes) become one frozen run
 * constant, `RunConfig.buildEntries`, plus the weapon type, `RunConfig.weaponType`.
 *
 * Per stat key (and per element for `elementPct`) the sum is clamped before it joins the
 * run's pool: a chance key to `[0, PERMANENT_BUILD_CHANCE_MAX]`, a `pct` key to
 * `[PERMANENT_BUILD_PCT_MIN, PERMANENT_BUILD_PCT_MAX]`; a flat-unit key (health, regeneration,
 * critical multiplier, damage reduction) is summed and not clamped here.
 *
 * Pure and allocation-bounded: it runs once at run start, never on the tick path, and reads
 * no clock and no random stream. Output order is fixed (stat-key list order, then element
 * order), so two runs with the same gear fold the same hash.
 */

import { classById, type WeaponType } from "@/content/classes";
import {
  PERMANENT_BUILD_CHANCE_MAX,
  PERMANENT_BUILD_PCT_MAX,
  PERMANENT_BUILD_PCT_MIN,
  baseItemById,
  isChanceStat,
  itemStatEntries,
  type BuildEntry,
  type GearLevelled,
} from "@/content/gear";
import { UPGRADE_STAT_KEYS, type ClassId } from "@/content/keys";
import type { Element } from "@/core/content-enums";

/** `Element`'s declaration order, the tie-break for the per-element `elementPct` lines. */
const ELEMENT_ORDER: readonly Element[] = [
  "Physical",
  "Fire",
  "Water",
  "Lightning",
  "Earth",
  "Shadow",
];

/** `R-22.8` — sum and clamp `lines`, one entry per (stat, element), in the fixed order. */
export function foldBuildEntries(lines: readonly BuildEntry[]): BuildEntry[] {
  const out: BuildEntry[] = [];
  for (const stat of UPGRADE_STAT_KEYS) {
    for (let e = -1; e < ELEMENT_ORDER.length; e += 1) {
      const element = e < 0 ? undefined : ELEMENT_ORDER[e];
      let sum = 0;
      let mode: BuildEntry["mode"] | null = null;
      for (const line of lines) {
        if (line.stat !== stat || line.element !== element) continue;
        sum += line.value;
        mode = line.mode;
      }
      if (mode === null) continue;
      let value = sum;
      if (isChanceStat(stat)) {
        value = Math.min(Math.max(sum, 0), PERMANENT_BUILD_CHANCE_MAX);
      } else if (mode === "pct") {
        value = Math.min(Math.max(sum, PERMANENT_BUILD_PCT_MIN), PERMANENT_BUILD_PCT_MAX);
      }
      out.push(element === undefined ? { stat, mode, value } : { stat, mode, value, element });
    }
  }
  return out;
}

/** What a launch folds from the equipped gear. */
export interface GearFold {
  /** `R-23.15` — `RunConfig.buildEntries` (gear only; the tree joins in branch B5). */
  readonly buildEntries: readonly BuildEntry[];
  /** `R-23.15` — `RunConfig.weaponType`, or `undefined` with no weapon equipped. */
  readonly weaponType: WeaponType | undefined;
}

/**
 * `R-23.15` — fold the items `classId` has equipped, each at its current level. An item whose
 * base is unknown, whose class is another class's, or whose slot the class does not hold is
 * ignored: the sim never sees an item the class could not wear.
 */
export function foldEquippedGear(classId: ClassId, items: readonly GearLevelled[]): GearFold {
  const def = classById(classId);
  const lines: BuildEntry[] = [];
  let weaponType: WeaponType | undefined;
  if (def === undefined) return { buildEntries: [], weaponType };
  for (const item of items) {
    const base = baseItemById(item.baseId);
    if (base === undefined) continue;
    if (base.classId !== undefined && base.classId !== classId) continue;
    if (!def.slots.includes(base.slot)) continue;
    if (base.slot === "weapon" && base.weaponType !== undefined) weaponType = base.weaponType;
    for (const line of itemStatEntries(item)) lines.push(line);
  }
  return { buildEntries: foldBuildEntries(lines), weaponType };
}
