/** A valid play history entry (`12-save.md` §17) for the history tests; `over` replaces fields. */

import type { RunHistoryEntry, RunResultSummary } from "@/core/contracts";
import type { UpgradeDefId } from "@/core/ids";

export function summary(over: Partial<RunResultSummary> = {}): RunResultSummary {
  return {
    runSeed: 7,
    contentVersion: "c7a1f0e2",
    mode: "classic",
    outcome: "failure",
    runTimeS: 312.5,
    survivalSeconds: 312.5,
    playerLevel: 12,
    regionsCleared: 1,
    killsByTier: {
      basic: 120,
      fast: 30,
      tank: 4,
      ranged: 9,
      explosive: 2,
      elite: 1,
      miniboss: 0,
      guardian: 0,
      finalboss: 0,
    },
    totalKills: 166,
    bossesDefeated: 0,
    damageDealt: 9000.25,
    damageTaken: 410,
    score: 0,
    essenceBySource: {
      kill: 12,
      elite: 3,
      boss: 0,
      regionClear: 5,
      skip: 0,
      xpCap: 0,
      runComplete: 0,
      survivalScore: 0,
      roundEvent: 0,
    },
    essenceEarned: 20,
    unlocksEarned: [],
    loot: {
      items: [
        { baseId: "wildgrip_gloves", rarity: "rare", affixes: [{ affixId: "crit", q: 0.4 }] },
      ],
      emberShards: 2,
      aetherCores: 0,
      gold: 35,
      mendingSigils: 0,
    },
    ...over,
  };
}

export function historyEntry(
  endedAt: number,
  over: Partial<RunHistoryEntry> = {},
): RunHistoryEntry {
  return {
    id: `${endedAt}-7`,
    endedAt,
    creatureId: "emberling",
    difficulty: "Normal",
    summary: summary(),
    picks: [
      { upgradeDefId: "fireball" as UpgradeDefId, category: "NewAbility", newLevel: 1 },
      { upgradeDefId: "fireball" as UpgradeDefId, category: "AbilityUpgrade", newLevel: 2 },
    ],
    defense: null,
    ...over,
  };
}
