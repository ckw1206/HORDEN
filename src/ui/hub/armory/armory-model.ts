/**
 * `ui/hub/armory/armory-model` — the Armory's cost and refund figures, derived from the
 * read model with the `content/gear` formulas (`R-23.6`, `R-23.7`, `R-23.20`). The profile
 * stores only an item's level and reroll count, so what an item has spent is the sum of its
 * past steps; each step's gold is rounded up to a whole gold, the way the save charges it
 * (`R-23.17`: the balance is a whole number).
 */

import {
  GEAR_SALVAGE_CORES,
  GEAR_SALVAGE_SHARDS,
  REROLL_SHARDS,
  rerollGold,
  SALVAGE_GOLD_REFUND_PCT,
  SALVAGE_UPGRADE_REFUND_PCT,
  upgradeCost,
} from "@/content/gear";
import type { GearItemView, InventoryReadModel } from "@/core/contracts";
import type { GearAmounts } from "../../root/kit";

/** Materials and gold, the units of every cost and refund. */
export type Amounts = GearAmounts;

/** What the player holds of each unit. */
export function balancesOf(inventory: InventoryReadModel, goldBalance: number): Amounts {
  return {
    ember_shard: inventory.emberShards,
    aether_core: inventory.aetherCores,
    gold: goldBalance,
  };
}

/** `R-23.6` — the cost of the next upgrade step, or `null` at the rarity's maximum. */
export function upgradeCostOf(item: GearItemView): Amounts | null {
  const step = upgradeCost(item.rarity, item.upgradeLevel);
  if (step === null) return null;
  return {
    ember_shard: step.ember_shard,
    aether_core: step.aether_core,
    gold: Math.ceil(step.gold),
  };
}

/** `R-23.20` — the cost of the item's next reroll. */
export function rerollCostOf(item: GearItemView): Amounts {
  return {
    ember_shard: REROLL_SHARDS,
    aether_core: 0,
    gold: Math.ceil(rerollGold(item.rarity, item.rerolls)),
  };
}

/** What the item has spent on its upgrades and rerolls (`R-23.7`'s `x` and `g`). */
export function spentOf(item: GearItemView): Amounts {
  let shards = 0;
  let cores = 0;
  let gold = 0;
  for (let level = 0; level < item.upgradeLevel; level += 1) {
    const step = upgradeCost(item.rarity, level);
    if (step === null) break;
    shards += step.ember_shard;
    cores += step.aether_core;
    gold += Math.ceil(step.gold);
  }
  for (let n = 0; n < item.rerolls; n += 1) gold += Math.ceil(rerollGold(item.rarity, n));
  return { ember_shard: shards, aether_core: cores, gold };
}

/** `R-23.7` — what salvaging the item returns. */
export function refundOf(item: GearItemView): Amounts {
  const spent = spentOf(item);
  return {
    ember_shard:
      GEAR_SALVAGE_SHARDS[item.rarity] + Math.floor(SALVAGE_UPGRADE_REFUND_PCT * spent.ember_shard),
    aether_core:
      GEAR_SALVAGE_CORES[item.rarity] + Math.floor(SALVAGE_UPGRADE_REFUND_PCT * spent.aether_core),
    gold: Math.floor(SALVAGE_GOLD_REFUND_PCT * spent.gold),
  };
}

/** What is missing to pay `cost` from `held`, or `null` when it can be paid. */
export function shortfallOf(cost: Amounts, held: Amounts): Amounts | null {
  const need = {
    ember_shard: Math.max(0, cost.ember_shard - held.ember_shard),
    aether_core: Math.max(0, cost.aether_core - held.aether_core),
    gold: Math.max(0, cost.gold - held.gold),
  };
  return need.ember_shard > 0 || need.aether_core > 0 || need.gold > 0 ? need : null;
}
