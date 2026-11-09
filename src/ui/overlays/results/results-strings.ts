/**
 * `ui/overlays/results/results-strings` — the results screen's copy beyond the headline and
 * the first five labels in `overlay-strings`. The four guest-path strings are the
 * owner-ratified C3, C4 and C5 of `08` §2.5.5 and §8.4, verbatim.
 */

import type { EnemyTier } from "@/core/content-enums";
import type { EssenceBySourceSummary, RunSummaryOutcome } from "@/core/contracts";

export const RESULTS_EXTRA_STRINGS = {
  survivalTime: "Survival time",
  regionsCleared: "Regions cleared",
  bossesDefeated: "Bosses defeated",
  damageDealt: "Damage dealt",
  damageTaken: "Damage taken",
  score: "Score",
  killsHeading: "Kills by type",
  essenceHeading: "Essence",
  essenceNone: "No Essence earned",
  essenceTotal: "Total",
  unlocksHeading: "Unlocked",
  seed: "Seed",
  contentVersion: "Content version",
  /** `08` §4.1, §8.4 step 5: the action formerly labelled "Main Menu". */
  camp: "Camp",
  thisRunHeading: "This run",
  recapHeading: "Unlocked · Recap",
  picksHeading: "Picks in order",
  noPicks: "No picks this run",
  details: "Kills by type, damage, seed · details",
  zeroSources: (count: number): string => `${count} ${count === 1 ? "source" : "sources"} at zero`,
  balanceKept: (balance: string): string => `Progress kept · balance ◆ ${balance}`,
  /** `08` §8.4 step 5, label C5. */
  keepProgress: "Keep progress?",
  keepRequested: "Keep progress? requested",
  saving: "Saving…",
  kept: "Progress kept",
  unlockEarned: "Earned this run",
  unlockNotKept: "Earned, not kept yet",
  unlockKept: "Kept",
  /** C3, `08` §2.5.5. */
  rankKept: "Your character's rank was kept on this device.",
  /** C4, `08` §2.5.5. */
  unbanked: "Unlocks and Essence from this run are kept only if you choose Keep progress.",
} as const;

/** The reveal's five steps, `08` §8.4, as the step rail names them (UI v2 §5.7). */
export const STEP_RAIL: readonly string[] = ["Outcome", "Stats", "Essence", "Unlocks", "Actions"];

/** One line under the headline; the abandoned line differs from the dead one. */
export const OUTCOME_SUBLINES: Readonly<Record<RunSummaryOutcome, string>> = {
  victory: "The final region is clear.",
  failure: "Your creature was defeated.",
  abandoned: "You left this run early.",
};

export const TIER_LABELS: Readonly<Record<EnemyTier, string>> = {
  basic: "Basic",
  fast: "Fast",
  tank: "Tank",
  ranged: "Ranged",
  explosive: "Explosive",
  elite: "Elite",
  miniboss: "Mini-boss",
  guardian: "Guardian",
  finalboss: "Final boss",
};

/** `R-15.4` ledger sources, in ledger order. */
export const ESSENCE_SOURCE_LABELS: Readonly<Record<keyof EssenceBySourceSummary, string>> = {
  kill: "Kills",
  elite: "Elites",
  boss: "Bosses",
  regionClear: "Regions cleared",
  skip: "Level-up skips",
  xpCap: "Extra XP",
  runComplete: "Run completion",
  survivalScore: "Survival score",
  roundEvent: "Round events",
};

/** Display order of `EnemyTier` (`R-9.1`). */
export const TIER_ORDER: readonly EnemyTier[] = [
  "basic",
  "fast",
  "tank",
  "ranged",
  "explosive",
  "elite",
  "miniboss",
  "guardian",
  "finalboss",
];

/** Display order of the ledger sources (`R-15.4`). */
export const ESSENCE_SOURCE_ORDER: readonly (keyof EssenceBySourceSummary)[] = [
  "kill",
  "elite",
  "boss",
  "regionClear",
  "skip",
  "xpCap",
  "runComplete",
  "survivalScore",
  "roundEvent",
];
