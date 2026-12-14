/**
 * `sim/defense/effects` — the numbers a state's tiers and Vow make in force (D-682).
 * Pure reads of `content/defense`; no state is written here.
 */

import { BRANCHES, DEFENSE, GODDESS, OMENS, TREE, VOWS, type BranchId } from "@/content/defense";
import type { DefenseState } from "./state";

function sumTo(values: readonly number[], tier: number): number {
  let s = 0;
  for (let i = 0; i < tier && i < values.length; i += 1) s += values[i] ?? 0;
  return s;
}

function tier(s: DefenseState, b: BranchId): number {
  return s.tiers[BRANCHES.indexOf(b)] ?? 0;
}

export interface Derived {
  boltDamage: number;
  boltRangeM: number;
  boltIntervalTicks: number;
  boltPierce: number;
  maxHp: number;
  wardMax: number;
  thornsPct: number;
  killDevotionMult: number;
  clearDevotionMult: number;
  interestPct: number;
  bossDouble: boolean;
  clearHeal: number;
  selfRegenPerS: number;
  auraRegenPerS: number;
  reviveMult: number;
  sanctuaryRegenPerS: number;
  hasStarfall: boolean;
  hasDome: boolean;
  hasSecondDawn: boolean;
}

/**
 * Dawnbolt's reach from her centre, metres: the base plus the Radiance tiers' range steps. One source
 * for the fight step and the render snapshot's range ring; reads without allocating.
 */
export function boltRangeM(s: DefenseState): number {
  return GODDESS.boltRangeM + sumTo(TREE.radiance.rangeM, tier(s, "radiance"));
}

export function deriveStats(s: DefenseState): Derived {
  const rad = tier(s, "radiance");
  const aeg = tier(s, "aegis");
  const bou = tier(s, "bounty");
  const gra = tier(s, "grace");
  const vow = s.vowActive >= 0 ? VOWS[s.vowActive] : undefined;
  const rate = 1 + sumTo(TREE.radiance.ratePct, rad);
  return {
    boltDamage: GODDESS.boltDamage * (1 + sumTo(TREE.radiance.damagePct, rad)),
    boltRangeM: boltRangeM(s),
    boltIntervalTicks: Math.max(6, Math.round((GODDESS.boltIntervalS * 60) / rate)),
    boltPierce: sumTo(TREE.radiance.pierce, rad),
    maxHp: Math.round(
      (GODDESS.baseMaxHp + sumTo(TREE.aegis.maxHp, aeg)) * (vow?.goddessMaxHpMult ?? 1),
    ),
    wardMax: sumTo(TREE.aegis.ward, aeg),
    thornsPct: sumTo(TREE.aegis.thornsPct, aeg),
    killDevotionMult: 1 + sumTo(TREE.bounty.killPct, bou),
    clearDevotionMult: 1 + sumTo(TREE.bounty.clearPct, bou),
    interestPct: sumTo(TREE.bounty.interestPct, bou),
    bossDouble: bou >= 5,
    clearHeal: sumTo(TREE.bounty.clearHealPct, bou),
    selfRegenPerS: sumTo(TREE.grace.selfRegenPerS, gra),
    auraRegenPerS: sumTo(TREE.grace.auraRegenPerS, gra),
    reviveMult: 1 - sumTo(TREE.grace.reviveDiscountPct, gra),
    sanctuaryRegenPerS: GODDESS.sanctuaryRegenPerS * (1 + sumTo(TREE.grace.sanctuaryMult, gra)),
    hasStarfall: rad >= 5,
    hasDome: aeg >= 5,
    hasSecondDawn: gra >= 5,
  };
}

/** Multipliers the Vow and the current Omen lay on the round being fought. */
export function roundMultipliers(
  s: DefenseState,
  elite: boolean,
): { hp: number; count: number; goddessDamage: number; devotion: number } {
  const vow = s.vowActive >= 0 ? VOWS[s.vowActive] : undefined;
  const omen = elite && s.omen >= 0 ? OMENS[s.omen] : undefined;
  return {
    hp: (vow?.enemyHpMult ?? 1) * (omen?.enemyHpMult ?? 1),
    count: (vow?.enemyCountMult ?? 1) * (omen?.enemyCountMult ?? 1),
    goddessDamage: (vow?.goddessDamageMult ?? 1) * (omen?.goddessDamageMult ?? 1),
    devotion: (vow?.devotionMult ?? 1) * (omen?.devotionMult ?? 1),
  };
}

/** Whether the altar allows buying the next tier of `branch` now, and its cost. */
export function nextTierCost(s: DefenseState, branch: BranchId, costs: readonly number[]): number {
  const t = tier(s, branch);
  return t >= costs.length ? -1 : (costs[t] ?? -1);
}

export function roundIsBoss(round: number): boolean {
  return DEFENSE.bossRounds.includes(round) || (round > DEFENSE.rounds && round % 5 === 0);
}
