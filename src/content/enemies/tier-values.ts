/**
 * `content/enemies/tier-values` — the **single declaration site** for `R-9.1`'s
 * per-tier XP and Essence values (L1).
 *
 * **Why this file exists.** `R-9.1` fixes XP per orb and Essence per kill per
 * tier, and `06` §2.1 requires that a record's `xpValue`/`essenceValue` *agree
 * with its tier's row* so the economy stays single-sourced. The record reads its
 * values from here, and the validator compares the record against the same row —
 * so a record can neither restate a number nor drift from it.
 *
 * **The rule is cited, not restated, at use sites.** Every archetype record still
 * carries `xpValue`/`essenceValue` (that is `06` §2.1's field set, which this
 * task transcribes faithfully); what this module removes is the *second literal*.
 * The records assign from {@link tierXpValue} / {@link tierEssenceValue}, so
 * `R-9.1` has exactly one numeric home (`AGENTS.md` §1).
 *
 * `R-9.1`'s third column, the enemy tier score, is read by `R-1.13`'s scoring
 * path rather than by an enemy record, so it is exposed here for that consumer
 * but is not a field of `EnemyDef`.
 *
 * **Fetch policy.** Keyed `Map` lookups, never iteration (`AGENTS.md` §4).
 */

import type { EnemyTier } from "@/core/content-enums";

/** One `R-9.1` tier row. */
export interface TierValueRow {
  /** `R-9.1` column "XP per orb", per orb before the region multiplier. */
  readonly xpValue: number;
  /** `R-9.1` column "Essence per kill" (`R-15.2`). */
  readonly essenceValue: number;
  /** `R-9.1` column "Enemy tier score" (`R-1.13`). */
  readonly tierScore: number;
}

/**
 * `R-9.1`'s nine rows, in the rulebook's table order. All nine tiers are present
 * — including `miniboss`, which no MVP encounter spawns (`R-11.19`) but whose
 * row `R-11.19` explicitly retains for the spawn/score code paths.
 */
const ROWS: readonly (readonly [EnemyTier, TierValueRow])[] = [
  ["basic", { xpValue: 4, essenceValue: 1, tierScore: 10 }],
  ["fast", { xpValue: 2, essenceValue: 1, tierScore: 10 }],
  ["tank", { xpValue: 6, essenceValue: 2, tierScore: 20 }],
  ["ranged", { xpValue: 4, essenceValue: 2, tierScore: 20 }],
  ["explosive", { xpValue: 4, essenceValue: 2, tierScore: 20 }],
  ["elite", { xpValue: 25, essenceValue: 5, tierScore: 100 }],
  ["miniboss", { xpValue: 60, essenceValue: 15, tierScore: 500 }],
  ["guardian", { xpValue: 250, essenceValue: 50, tierScore: 2000 }],
  ["finalboss", { xpValue: 800, essenceValue: 150, tierScore: 10000 }],
];

/** The `R-9.1` rows keyed by tier. Built once at module load. */
export const TIER_VALUES: ReadonlyMap<EnemyTier, TierValueRow> = new Map(ROWS);

/**
 * The `R-9.1` row for a tier, or throw a named diagnostic. A missing tier means
 * `R-9.1`'s table is incomplete, which is a rulebook-coverage defect worth
 * naming rather than an `undefined` reaching a reward calculation.
 */
export function tierValueRow(tier: EnemyTier): TierValueRow {
  const row = TIER_VALUES.get(tier);
  if (row === undefined) {
    throw new Error(
      `tier-values: no R-9.1 row for tier "${tier}" — R-9.1 owns the xp/essence value for every EnemyTier member.`,
    );
  }
  return row;
}

/** `R-9.1`'s XP-per-orb value for a tier. The one numeric home for that column. */
export function tierXpValue(tier: EnemyTier): number {
  return tierValueRow(tier).xpValue;
}

/** `R-9.1`'s Essence-per-kill value for a tier (`R-15.2`). */
export function tierEssenceValue(tier: EnemyTier): number {
  return tierValueRow(tier).essenceValue;
}

/** `R-9.1`'s enemy tier score for a tier (`R-1.13`). */
export function tierScore(tier: EnemyTier): number {
  return tierValueRow(tier).tierScore;
}
