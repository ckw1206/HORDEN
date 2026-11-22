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
import {
  clampedRank,
  guaranteedSignatures,
  isKind,
  treeByClass,
  type BuildTuning,
  type TreeAllocation,
  type TreeEntry,
} from "@/content/skill-trees";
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
  /** `R-22.8` — `RunConfig.heartwoods`: the held keystones' heartwood ids, ascending. */
  readonly heartwoods: readonly string[];
  /** `R-22.19` — `RunConfig.buildTunings`: ascending ability id, then field. */
  readonly tunings: readonly BuildTuning[];
  /** `R-22.17`, `R-22.19` — `RunConfig.guaranteedOffers`: signature upgrade ids in order. */
  readonly guaranteedOffers: readonly string[];
}

function treeLine(entry: TreeEntry): BuildEntry {
  const mode = entryModeOf(entry.stat);
  return entry.element === undefined
    ? { stat: entry.stat, mode, value: entry.value }
    : { stat: entry.stat, mode, value: entry.value, element: entry.element };
}

/** Code-unit order, the sim's string order (`AGENTS.md` §4). */
function byCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * `R-22.19` — the stat lines, heartwood ids, tunings and guaranteed offers of the ranks
 * `classId` has allocated. A node id that names no node of the class's tree, the start node
 * and a rank below 1 are ignored, and a rank above the node's maximum is clamped, so the sim
 * never sees a node or rank the tree does not hold. A passive's entry joins the lines once per
 * rank, a bundle once, a keystone's heartwood entries once (inside the clamp).
 */
export function foldTreeNodes(
  classId: ClassId,
  allocation: TreeAllocation,
  lines: BuildEntry[],
): { heartwoods: string[]; tunings: BuildTuning[]; guaranteedOffers: string[] } {
  const heartwoods: string[] = [];
  const sums = new Map<string, BuildTuning>();
  const out = { heartwoods, tunings: [] as BuildTuning[], guaranteedOffers: [] as string[] };
  const tree = treeByClass(classId);
  if (tree === undefined) return out;
  for (const node of tree.nodes) {
    if (isKind(node, "start")) continue;
    const rank = clampedRank(allocation, node);
    if (rank < 1) continue;
    for (const entry of node.entries ?? []) {
      const times = isKind(node, "passive") ? rank : 1;
      for (let i = 0; i < times; i += 1) lines.push(treeLine(entry));
    }
    for (const tuning of node.tunings ?? []) {
      // R-22.23: an attribute tuning folds like an ability's, keyed apart by its attribute id.
      for (const attributeId of tuning.attributeIds ?? []) {
        const key = `\u0001${attributeId}\u0000${tuning.field}`;
        const prev = sums.get(key);
        const value = tuning.value * rank + (prev === undefined ? 0 : prev.value);
        sums.set(key, { abilityId: "", attributeId, field: tuning.field, value });
      }
      for (const abilityId of tuning.abilityIds) {
        const key = `${abilityId}\u0000${tuning.field}`;
        const prev = sums.get(key);
        // R-16.6: no `**`; a rank multiplies the factor in again, one step at a time.
        let value = tuning.field === "cooldownMult" ? 1 : tuning.value * rank;
        if (tuning.field === "cooldownMult")
          for (let r = 0; r < rank; r += 1) value *= tuning.value;
        const folded =
          prev === undefined
            ? value
            : tuning.field === "cooldownMult"
              ? prev.value * value
              : prev.value + value;
        sums.set(key, { abilityId, field: tuning.field, value: folded });
      }
    }
    if (node.heartwoodId === undefined) continue;
    const effect = heartwoodById(node.heartwoodId);
    if (effect === undefined) continue;
    for (const entry of effect.entries) lines.push(treeLine(entry));
    heartwoods.push(effect.id);
  }
  heartwoods.sort(byCodeUnit);
  out.tunings = [...sums.values()].sort(
    (a, b) =>
      byCodeUnit(a.abilityId, b.abilityId) ||
      byCodeUnit(a.attributeId ?? "", b.attributeId ?? "") ||
      byCodeUnit(a.field, b.field),
  );
  out.guaranteedOffers = guaranteedSignatures(tree, allocation).map(
    (n) => n.signatureUpgradeId as string,
  );
  return out;
}

/**
 * `R-22.8`, `R-23.15` — the whole permanent build: equipped gear and allocated tree ranks
 * folded into one clamped entry list, plus the weapon type, the heartwood ids, the tunings and
 * the guaranteed offers.
 */
export function foldBuild(
  classId: ClassId,
  items: readonly GearLevelled[],
  allocation: TreeAllocation,
): BuildFold {
  const lines: BuildEntry[] = [];
  const gear = gearLines(classId, items, lines);
  const tree = foldTreeNodes(classId, allocation, lines);
  return {
    buildEntries: foldBuildEntries(lines),
    weaponType: gear,
    heartwoods: tree.heartwoods,
    tunings: tree.tunings,
    guaranteedOffers: tree.guaranteedOffers,
  };
}

/** `R-23.15` — fold the gear alone (no tree). */
export function foldEquippedGear(classId: ClassId, items: readonly GearLevelled[]): GearFold {
  const { buildEntries, weaponType } = foldBuild(classId, items, {});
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
