/**
 * `R-23.21`'s measure under `R-23.24`'s odds: the expected gold to raise a fresh item from +0 to
 * its maximum, every attempt paid in full (`R-23.6`). A fail retries at the same level, a reset
 * restarts at the reset floor (+0 at ★0, `R-23.35`), and a break is repaired (`R-23.27`, no gold)
 * and retried at the same level.
 *
 * Solved exactly, not sampled: with `E(L)` the expected gold from level `L`, each `E(L)` is
 * `a(L) + k(L) × E(floor)`, built down from `E(cap) = 0`, so `E(floor) = a(floor) / (1 − k(floor))`.
 */

import { levelCapOf, resetFloorOf, upgradeCost, upgradeOdds } from "@/content/gear";
import type { GearRarity } from "@/content/keys";

/** Expected gold from the reset floor of ★`awakening` to its level cap; ★0 is +0 → +10. */
export function expectedUpgradeGold(rarity: GearRarity, awakening = 0): number {
  const floor = resetFloorOf(awakening);
  let a = 0;
  let k = 0;
  for (let level = levelCapOf(awakening) - 1; level >= floor; level -= 1) {
    const gold = Math.ceil((upgradeCost(rarity, level, awakening) as { gold: number }).gold);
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
