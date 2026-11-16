/**
 * Shared fixtures for the meta-progression transform tests. Pure data
 * factories — no assertions, no vi, no clock (the modules under test carry no
 * time; these tests prove it by never supplying any).
 *
 * `makeResult` builds a full, honest `RunResult` (the interface at
 * `src/sim/progression/run-result.ts`, 05 §6) with every field
 * populated — the shape `buildRunResult` produces (`tallied: true`), so the
 * not-tallied sentinel cases opt in explicitly via overrides, mirroring
 * `run-result.ts/`.
 */

import { EMPTY_LOOT_LEDGER } from "@/core/contracts";
import { defaultProfile } from "@/services/save/defaults";
import type { MetaUpgradeId, ProfileDoc, ProgressDoc, StatisticsDoc } from "@/services/save/types";
import type { EnemyTier } from "@/core/content-enums";
import type { RunResult } from "@/sim";

/** JSON round-trip clone — the purity control: deep-equal against this. */
export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Recursively freeze — mimics `buildRunResult`'s frozen payload
 * (`run-result.ts`); a transform that tried to mutate the payload would
 * throw in strict mode instead of silently corrupting it. */
export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) {
      deepFreeze(child);
    }
  }
  return value;
}

const ZEROED_KILLS_BY_TIER: Readonly<Record<EnemyTier, number>> = {
  basic: 0,
  fast: 0,
  tank: 0,
  ranged: 0,
  explosive: 0,
  elite: 0,
  miniboss: 0,
  guardian: 0,
  finalboss: 0,
};

/** A tallied, failure-outcome Survival payload; override per test. */
export function makeResult(overrides: Partial<RunResult> = {}): RunResult {
  return {
    runSeed: 1001,
    mode: "survival",
    outcome: "failure",
    contentVersion: "test-content-fingerprint",
    runTimeS: 120,
    survivalSeconds: 120,
    playerLevel: 7,
    regionsCleared: 0,
    killsByTier: ZEROED_KILLS_BY_TIER,
    totalKills: 10,
    bossesDefeated: 0,
    damageDealt: 500,
    damageTaken: 300,
    score: 250,
    essenceBySource: {
      kill: 40,
      elite: 0,
      boss: 0,
      regionClear: 0,
      skip: 0,
      xpCap: 0,
      runComplete: 0,
      survivalScore: 0,
      roundEvent: 0,
    },
    essenceEarned: 40,
    unlocksEarned: [],
    loot: EMPTY_LOOT_LEDGER, // R-23.14: a run with nothing collected
    ...overrides,
  };
}

export interface ProfileOptions {
  balance?: number;
  levels?: Partial<Record<MetaUpgradeId, number>>;
  ownedCreatureIds?: string[];
  statistics?: Partial<StatisticsDoc>;
  stages?: ProgressDoc["stages"];
  lastSettledRunId?: number;
}

/** A validated-shape ProfileDoc starting from `defaultProfile()`, with the
 * named domains overridden wholesale/partially. */
export function makeProfile(options: ProfileOptions = {}): ProfileDoc {
  const base = defaultProfile();
  return {
    currency: {
      essenceBalance: options.balance ?? base.currency.essenceBalance,
      goldBalance: base.currency.goldBalance,
    },
    metaUpgrades: { levels: { ...base.metaUpgrades.levels, ...options.levels } },
    unlocks: {
      ownedCreatureIds: options.ownedCreatureIds ?? [...base.unlocks.ownedCreatureIds],
    },
    statistics: { ...base.statistics, ...options.statistics },
    progress: { stages: options.stages ?? { ...base.progress.stages } },
    achievements: {},
    inventory: base.inventory,
    skillTrees: base.skillTrees,
    lastSettledRunId: options.lastSettledRunId ?? base.lastSettledRunId,
  };
}
