/**
 * `R-23.21`'s measure under `R-23.24`'s odds: the expected gold to raise a fresh item from +0 to
 * its maximum, every attempt paid in full (`R-23.6`). A fail retries at the same level, a reset
 * restarts at +0, and a break is repaired (`R-23.27`, no gold) and retried at the same level.
 *
 * Solved exactly, not sampled: with `E(L)` the expected gold from level `L`, each `E(L)` is
 * `a(L) + k(L) × E(0)`, built down from `E(max) = 0`, so `E(0) = a(0) / (1 − k(0))`.
 */

import { GEAR_UPGRADE_MAX, upgradeCost, upgradeOdds } from "@/content/gear";
import type { GearRarity } from "@/content/keys";

export function expectedUpgradeGold(rarity: GearRarity): number {
  let a = 0;
  let k = 0;
  for (let level = GEAR_UPGRADE_MAX[rarity] - 1; level >= 0; level -= 1) {
    const gold = Math.ceil((upgradeCost(rarity, level) as { gold: number }).gold);
    const odds = upgradeOdds(level);
    if (odds === null) {
      a += gold;
      continue;
    }
    const success = odds[0] / 100;
    const reset = odds[2] / 100;
    a = (gold + success * a) / (success + reset);
    k = (success * k + reset) / (success + reset);
  }
  return a / (1 - k);
}
