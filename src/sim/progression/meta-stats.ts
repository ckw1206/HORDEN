/**
 * `sim/progression/meta-stats` — the permanent-upgrade term of a run (`R-15.13`).
 *
 * {@link metaStatsFromLevels} turns the profile's five upgrade levels into the five clamped meta
 * fractions a run carries as `RunConfig.metaStats` (`R-15.5`, `R-15.9`). {@link resolveMetaStats}
 * freezes that record into the {@link ResolvedMetaStats} the run keeps on its progression row, read
 * by the stat folds of `derived-stats` as the last factor after every in-run modifier (`R-6.2`).
 *
 * Determinism (`AGENTS.md` §4): arithmetic over the authored upgrade list in its listed order; no
 * clock, no randomness, no `Map`/object-key iteration.
 *
 * Layer: L2 (`sim`), importing `content/meta` and `core/contracts` downward.
 */

import type { MetaStatKey, MetaStats, MetaUpgradeId } from "@/core/contracts";
import { META_STAT_MULT_CAP, META_UPGRADE_DEFS, type MetaUpgradeDef } from "@/content/meta";

/** The five meta stat keys in the fixed order the run fold and the vector use. */
export const META_STAT_KEYS = [
  "maxHealthPct",
  "damagePct",
  "moveSpeedPct",
  "critChance",
  "healingEffectivenessPct",
] as const satisfies readonly MetaStatKey[];

/** `R-15.9` — the most one stat's meta term can reach, `META_STAT_MULT_CAP − 1`. */
export const META_STAT_TERM_MAX = META_STAT_MULT_CAP - 1;

/** The profile's upgrade levels; a missing id reads as level 0. */
export type MetaLevels = Readonly<Partial<Record<MetaUpgradeId, number>>>;

/**
 * `R-15.13` — the run's frozen meta term: the five clamped fractions, all present, plus the same
 * values as a `vector` in {@link META_STAT_KEYS} order (the shape the hash folds) and `isEmpty`
 * (every term zero, the fresh-profile case).
 */
export interface ResolvedMetaStats {
  readonly maxHealthPct: number;
  readonly damagePct: number;
  readonly moveSpeedPct: number;
  readonly critChance: number;
  readonly healingEffectivenessPct: number;
  readonly vector: readonly number[];
  readonly isEmpty: boolean;
}

/** A level as a whole number in `[0, levelMax]`; a non-finite level reads as 0. */
function wholeLevel(level: number | undefined, levelMax: number): number {
  if (level === undefined || !Number.isFinite(level) || level <= 0) return 0;
  return level > levelMax ? levelMax : Math.floor(level);
}

/**
 * `R-15.13` + `R-15.9` — the clamped meta term per stat for the given upgrade levels:
 * `m_stat = clamp(Σ effectPerLevel × level, 0, META_STAT_MULT_CAP − 1)` over every upgrade feeding
 * the stat, so two upgrades on one stat add before the clamp. Every key is present in the result.
 */
export function metaStatsFromLevels(
  levels: MetaLevels,
  defs: readonly MetaUpgradeDef[] = META_UPGRADE_DEFS,
): Required<MetaStats> {
  const sums = [0, 0, 0, 0, 0];
  for (let i = 0; i < defs.length; i += 1) {
    const def = defs[i]!;
    const slot = META_STAT_KEYS.indexOf(def.stat);
    sums[slot] = sums[slot]! + def.effectPerLevel * wholeLevel(levels[def.id], def.levelMax);
  }
  const clamped = (slot: number): number => {
    const sum = sums[slot]!;
    return sum < 0 ? 0 : sum > META_STAT_TERM_MAX ? META_STAT_TERM_MAX : sum;
  };
  return {
    maxHealthPct: clamped(0),
    damagePct: clamped(1),
    moveSpeedPct: clamped(2),
    critChance: clamped(3),
    healingEffectivenessPct: clamped(4),
  };
}

/**
 * Freeze `metaStats` into the run's {@link ResolvedMetaStats}. An absent record (a config built without one) or a key left out reads as zero; a
 * non-finite or negative value reads as zero. The values are taken as given, already clamped by
 * {@link metaStatsFromLevels} (`R-15.13`).
 */
export function resolveMetaStats(metaStats: MetaStats | undefined): ResolvedMetaStats {
  const read = (value: number | undefined): number =>
    value === undefined || !Number.isFinite(value) || value < 0 ? 0 : value;
  const m = metaStats ?? {};
  const maxHealthPct = read(m.maxHealthPct);
  const damagePct = read(m.damagePct);
  const moveSpeedPct = read(m.moveSpeedPct);
  const critChance = read(m.critChance);
  const healingEffectivenessPct = read(m.healingEffectivenessPct);
  const vector = Object.freeze([
    maxHealthPct,
    damagePct,
    moveSpeedPct,
    critChance,
    healingEffectivenessPct,
  ]);
  return Object.freeze({
    maxHealthPct,
    damagePct,
    moveSpeedPct,
    critChance,
    healingEffectivenessPct,
    vector,
    isEmpty: maxHealthPct + damagePct + moveSpeedPct + critChance + healingEffectivenessPct === 0,
  });
}

/** The resolved term of a fresh profile: every stat zero. */
export const EMPTY_META_STATS: ResolvedMetaStats = resolveMetaStats({});
