/**
 * `content/gear` — the equipment catalogue (`20-equipment.md`, `R-23`, L1): base items,
 * affixes, materials, the budget formulas and the load-time validator. Adding an item is one
 * record in `bases.ts`; adding an affix is one record in `affixes.ts` (`AGENTS.md` §3).
 */

import { CLASS_DEFS } from "@/content/classes";
import { AFFIXES } from "./affixes";
import { BASE_ITEMS } from "./bases";
import { validateGear, type GearIssue } from "./validate";

export * from "./constants";
export { AFFIXES, IMPLICIT_STAT } from "./affixes";
export { BASE_ITEMS } from "./bases";
export { MATERIALS, MATERIAL_IDS } from "./materials";
export {
  affixById,
  baseItemById,
  entryModeOf,
  implicitKey,
  isChanceStat,
  itemBudgetBp,
  itemStatEntries,
  rerollGold,
  rollableAffixes,
  upgradeCost,
} from "./stats";
export type { GearStatKey, UpgradeCost } from "./stats";
export { validateGear } from "./validate";
export type { GearIssue } from "./validate";
export type {
  AffixDef,
  AffixRoll,
  BaseItemDef,
  BuildEntry,
  BuildStatKey,
  GearLevelled,
  GearRoll,
  GearStat,
  MaterialDef,
  MaterialId,
} from "./types";

/** The gear issues of the shipped tables; empty when the content is valid. */
export function shippedGearIssues(): readonly GearIssue[] {
  return validateGear(BASE_ITEMS, AFFIXES, CLASS_DEFS);
}
