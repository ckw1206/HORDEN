/**
 * `tests/harness/mid-build` — the mid build of `R-11.25`'s calibration targets: what a player
 * part way through the meta progression carries into a run, as `createRunSim`'s
 * `allocatedNodes` and `equippedGear` (`DECISIONS.md` D-569).
 *
 * - Tree: the first {@link MID_BUILD_TREE_POINTS} points of the class's witness order
 *   (`tests/harness/tree-fill`), a legal 50-point fill with no rank above 2, so every prefix
 *   is a legal purchase order (`R-22.13`, `R-22.14`).
 * - Gear: one Rare item at {@link MID_BUILD_UPGRADE_LEVEL} in every slot the class holds
 *   (`R-23.1`): the class's own base for the slot, else the universal one, the first by record
 *   order. Its affixes are the first `GEAR_AFFIX_COUNT.rare` of the slot's list in ascending
 *   affix id, excluding the implicit stat and repeating no stat (`R-23.5`), each at
 *   {@link MID_BUILD_AFFIX_Q}, the middle of `[GEAR_AFFIX_ROLL_MIN, 1]`.
 */

import { classById } from "@/content/classes";
import { CHARACTER_DEFS } from "@/content/creatures";
import {
  BASE_ITEMS,
  GEAR_AFFIX_COUNT,
  GEAR_AFFIX_ROLL_MIN,
  implicitKey,
  rollableAffixes,
  type GearLevelled,
} from "@/content/gear";
import type { GearSlot } from "@/content/keys";
import { treeByClass, type TreeAllocation } from "@/content/skill-trees";
import { witnessFill } from "./tree-fill";

/** Tree points the mid build holds, of `TREE_POINTS_MAX`. */
export const MID_BUILD_TREE_POINTS = 25;
/** Upgrade level of every mid-build item. */
export const MID_BUILD_UPGRADE_LEVEL = 5;
/** Quality of every mid-build affix: the middle of the `R-23.5` roll range. */
export const MID_BUILD_AFFIX_Q = (GEAR_AFFIX_ROLL_MIN + 1) / 2;

export interface MidBuild {
  readonly allocatedNodes: TreeAllocation;
  readonly equippedGear: readonly GearLevelled[];
  /** The tree points in purchase order. */
  readonly treeOrder: readonly string[];
}

function midItem(classId: string, slot: GearSlot): GearLevelled {
  const base =
    BASE_ITEMS.find((b) => b.slot === slot && b.classId === classId) ??
    BASE_ITEMS.find((b) => b.slot === slot && b.classId === undefined);
  if (base === undefined) throw new Error(`mid build: no ${slot} base for ${classId}`);
  const taken = [implicitKey(slot)];
  const affixes: { affixId: string; q: number }[] = [];
  while (affixes.length < GEAR_AFFIX_COUNT.rare) {
    const next = rollableAffixes(slot, taken).sort((a, b) => (a.id < b.id ? -1 : 1))[0];
    if (next === undefined) throw new Error(`mid build: ${slot} has too few affixes`);
    affixes.push({ affixId: next.id, q: MID_BUILD_AFFIX_Q });
    taken.push(next);
  }
  return { baseId: base.id, rarity: "rare", upgradeLevel: MID_BUILD_UPGRADE_LEVEL, affixes };
}

/** The mid build of `classId`. */
export function midBuild(classId: string): MidBuild {
  const def = classById(classId);
  const tree = treeByClass(classId);
  if (def === undefined || tree === undefined)
    throw new Error(`mid build: unknown class ${classId}`);
  const treeOrder = witnessFill(tree).slice(0, MID_BUILD_TREE_POINTS);
  const allocatedNodes: Record<string, number> = {};
  for (const id of treeOrder) allocatedNodes[id] = (allocatedNodes[id] ?? 0) + 1;
  return {
    allocatedNodes,
    equippedGear: def.slots.map((slot) => midItem(classId, slot)),
    treeOrder,
  };
}

/** The mid build of a creature's class, as `createRunSim`'s build options. */
export function midBuildFor(creatureId: string): Pick<MidBuild, "allocatedNodes" | "equippedGear"> {
  const classId = CHARACTER_DEFS.find((c) => c.id === creatureId)?.classId;
  if (classId === undefined) throw new Error(`mid build: unknown creature ${creatureId}`);
  const { allocatedNodes, equippedGear } = midBuild(classId);
  return { allocatedNodes, equippedGear };
}
