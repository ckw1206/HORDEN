/**
 * `content/gear` — the equipment catalogue (`20-equipment.md`, `R-23`, L1): base items,
 * affixes, materials, the budget formulas and the load-time validator. Adding an item is one
 * record in `bases.ts`; adding an affix is one record in `affixes.ts` (`AGENTS.md` §3).
 */

import { CLASS_DEFS } from "@/content/classes";
import { AFFIXES } from "./affixes";
import { BASE_ITEMS } from "./bases";
import { validateGear, type GearIssue } from "./validate";

export {
  BP_WEIGHT,
  PERMANENT_BUILD_PCT_MIN,
  PERMANENT_BUILD_PCT_MAX,
  PERMANENT_BUILD_CHANCE_MAX,
  GEAR_AFFIX_COUNT,
  GEAR_RARITY_BP,
  GEAR_SLOT_MULT,
  GEAR_UPGRADE_BP_PCT,
  GEAR_IMPLICIT_SHARE,
  GEAR_AFFIX_ROLL_MIN,
  GEAR_UPGRADE_MAX,
  GEAR_AWAKEN_CAPS,
  GEAR_AWAKEN_COST,
  GEAR_AWAKEN_MAX,
  GEAR_AWAKEN_SEALS,
  HARDENED_SEALS_PER_HARD_VICTORY,
  WARDEN_SEALS_PER_VICTORY,
  UPGRADE_SHARD_BASE,
  UPGRADE_SHARD_STEP,
  UPGRADE_CORE_FROM_LEVEL,
  GOLD_UPGRADE_BASE,
  GEAR_RARITY_COST_MULT,
  GEAR_SALVAGE_SHARDS,
  GEAR_SALVAGE_CORES,
  SALVAGE_UPGRADE_REFUND_PCT,
  SALVAGE_GOLD_REFUND_PCT,
  INVENTORY_CAPACITY,
  MATERIAL_STACK_MAX,
  ROUND_GEAR_CHANCE,
  ROUND_SHARDS_BASE,
  ROUND_SHARDS_EVERY,
  ROUND_CORE_CHANCE_BASE,
  ROUND_CORE_CHANCE_STEP,
  ROUND_CORE_CHANCE_MAX,
  ELITE_GEAR_CHANCE,
  ELITE_SHARDS,
  GUARDIAN_GEAR_COUNT,
  GUARDIAN_CORES,
  FINAL_BOSS_GEAR_COUNT,
  FINAL_BOSS_CORES,
  LOOT_GEAR_CHANCE_MULT,
  LOOT_QTY_MULT,
  GEAR_RARITY_WEIGHT,
  GEAR_RARITY_ROUND_STEP,
  GEAR_RARITY_ROUND_MULT_MAX,
  GEAR_RARITY_DIFFICULTY_MULT,
  LOOT_SCATTER_RADIUS_M,
  LOOT_PICKUP_LIVE_MAX,
  GOLD_BALANCE_MAX,
  GOLD_KILL_CHANCE,
  GOLD_KILL_AMOUNT_LIGHT,
  GOLD_KILL_AMOUNT_HEAVY,
  GOLD_TREASURE_IMP,
  GOLD_ELITE,
  GOLD_GUARDIAN,
  GOLD_FINAL_BOSS,
  GOLD_ROUND_BASE,
  GOLD_ROUND_STEP,
  GOLD_DIFFICULTY_MULT,
  GOLD_MERGE_RADIUS_M,
  GOLD_PICKUP_LIVE_MAX,
  GOLD_REROLL_BASE,
  GOLD_REROLL_DOUBLINGS_MAX,
  REROLL_SHARDS,
  GOLD_RUNS_TO_MAX_TARGET,
  GOLD_RUNS_TO_MAX_MIN,
  GOLD_RUNS_TO_MAX_MAX,
  ECONOMY_MIN_VICTORIES,
  GOLD_MODEL_KILLS,
  GOLD_MODEL_KILL_AMOUNT_MEAN,
  GEAR_UPGRADE_RISK_FROM,
  GEAR_UPGRADE_ODDS,
  GEAR_UPGRADE_RISK_MULT,
  REPAIR_SIGILS,
  LODESTONE_CHANCE,
  LODESTONE_PULL_SPEED_MPS,
  SIGIL_FINAL_BOSS_CHANCE,
  SIGIL_GUARDIAN_CHANCE,
} from "./constants";
export { AFFIXES, IMPLICIT_STAT } from "./affixes";
export { BASE_ITEMS } from "./bases";
export { MATERIALS, MATERIAL_IDS } from "./materials";
export {
  affixById,
  awakenCost,
  awakenSealCost,
  baseItemById,
  entryModeOf,
  implicitKey,
  isChanceStat,
  itemBudgetBp,
  itemStatEntries,
  levelCapOf,
  rerollGold,
  resetFloorOf,
  rollableAffixes,
  upgradeBudgetMult,
  upgradeCost,
  upgradeOdds,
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
