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
  entryModeOf,
  isChanceStat,
  itemStatEntries,
  type BuildEntry,
  type GearLevelled,
} from "@/content/gear";
import { UPGRADE_STAT_KEYS, type ClassId } from "@/content/keys";
import { isKind, treeByClass, type TreeEntry } from "@/content/skill-trees";
import type { Element } from "@/core/content-enums";
import { heartwoodById } from "@/sim/heartwoods";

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

/** What a launch folds from the equipped gear and the allocated tree nodes. */
export interface BuildFold extends GearFold {
  /** `R-22.8` — `RunConfig.heartwoods`: the allocated heartwood ids, ascending. */
  readonly heartwoods: readonly string[];
}

function treeLine(entry: TreeEntry): BuildEntry {
  const mode = entryModeOf(entry.stat);
  return entry.element === undefined
    ? { stat: entry.stat, mode, value: entry.value }
    : { stat: entry.stat, mode, value: entry.value, element: entry.element };
}

/**
 * `R-22.8` — the stat lines and heartwood ids of the nodes `classId` has allocated. A node id
 * that names no node of the class's tree, the start node and a repeated id are ignored, so the
 * sim never sees a node the tree does not hold. A heartwood's stat entries join the node lines
 * (inside the clamp); its id is listed in ascending order.
 */
export function foldTreeNodes(
  classId: ClassId,
  allocated: readonly string[],
  lines: BuildEntry[],
): string[] {
  const tree = treeByClass(classId);
  const heartwoods: string[] = [];
  if (tree === undefined) return heartwoods;
  const seen: string[] = [];
  for (const id of allocated) {
    if (seen.includes(id)) continue;
    const node = tree.nodes.find((n) => n.id === id);
    if (node === undefined || isKind(node, "start")) continue;
    seen.push(id);
    for (const entry of node.entries ?? []) lines.push(treeLine(entry));
    if (node.heartwoodId === undefined) continue;
    const effect = heartwoodById(node.heartwoodId);
    if (effect === undefined) continue;
    for (const entry of effect.entries) lines.push(treeLine(entry));
    heartwoods.push(effect.id);
  }
  return heartwoods.sort();
}

/**
 * `R-22.8`, `R-23.15` — the whole permanent build: equipped gear and allocated tree nodes
 * folded into one clamped entry list, plus the weapon type and the heartwood ids.
 */
export function foldBuild(
  classId: ClassId,
  items: readonly GearLevelled[],
  allocated: readonly string[],
): BuildFold {
  const lines: BuildEntry[] = [];
  const gear = gearLines(classId, items, lines);
  const heartwoods = foldTreeNodes(classId, allocated, lines);
  return { buildEntries: foldBuildEntries(lines), weaponType: gear, heartwoods };
}

/** `R-23.15` — fold the gear alone (no tree). */
export function foldEquippedGear(classId: ClassId, items: readonly GearLevelled[]): GearFold {
  const { buildEntries, weaponType } = foldBuild(classId, items, []);
  return { buildEntries, weaponType };
}

/**
 * `R-23.15` — push the lines of the items `classId` has equipped, each at its current level,
 * and return the weapon type. An item whose base is unknown, whose class is another class's,
 * or whose slot the class does not hold is ignored: the sim never sees an item the class
 * could not wear.
 */
function gearLines(
  classId: ClassId,
  items: readonly GearLevelled[],
  lines: BuildEntry[],
): WeaponType | undefined {
  const def = classById(classId);
  let weaponType: WeaponType | undefined;
  if (def === undefined) return weaponType;
  for (const item of items) {
    const base = baseItemById(item.baseId);
    if (base === undefined) continue;
    if (base.classId !== undefined && base.classId !== classId) continue;
    if (!def.slots.includes(base.slot)) continue;
    if (base.slot === "weapon" && base.weaponType !== undefined) weaponType = base.weaponType;
    for (const line of itemStatEntries(item)) lines.push(line);
  }
  return weaponType;
}
