/**
 * Overlay copy. Affordance names and the rarity and category vocabulary come from
 * `08` §7.1–§7.4 (Reroll, Banish, Skip; Common/Rare/Epic/Legendary; the five
 * categories); the results headlines and the action name come from `08` §8.3–§8.4.
 * The two headings and the stat labels are plain descriptive copy.
 */

import type { Rarity, RunMode, UpgradeCategory } from "@/core/content-enums";
import type { RunSummaryOutcome } from "@/core/contracts";

export const LEVEL_UP_STRINGS = {
  heading: "Level up",
  prompt: "Choose an upgrade",
  reroll: "Reroll",
  banish: "Banish focused card",
  /** `08` §7.3: the disabled label while the budget is 0. */
  noRerolls: "No rerolls",
  /** `08` §7.3: the disabled label while the budget is 0. */
  noBanishes: "No banishes",
  skip: "Skip · +◆ Essence",
  levelNew: "New",
  levelEvolve: "Evolve",
  levels: (current: number, next: number): string => `Lv ${current} → ${next}`,
  levelOnly: (level: number): string => `Lv ${level}`,
  freeSlots: (free: number, max: number): string => `${free} of ${max} slots free`,
  replaces: (names: string): string => `Replaces ${names}`,
  /** Round-end choice header (`R-19.9`, `R-19.10`): `Round N cleared — choose a reward`. */
  roundHeading: (roundIndex: number): string => `Round ${roundIndex} cleared — choose a reward`,
} as const;

/** `08` §7.2: a rarity is a label word plus a shape glyph, never colour alone. */
export const RARITY_GLYPHS: Readonly<Record<Rarity, string>> = {
  Common: "◇",
  Rare: "◆",
  Epic: "✦",
  Legendary: "★",
};

/** `08` §7.1 "Category tag" (`R-10.1`). */
export const CATEGORY_LABELS: Readonly<Record<UpgradeCategory, string>> = {
  NewAbility: "New ability",
  AbilityUpgrade: "Ability upgrade",
  Attribute: "Attribute",
  Passive: "Passive",
  Special: "Special",
};

/** `08` §8.4 step 1: "Defeated" / "Region Cleared" / "Run Abandoned". */
export const OUTCOME_HEADLINES: Readonly<Record<RunSummaryOutcome, string>> = {
  victory: "Region Cleared",
  failure: "Defeated",
  abandoned: "Run Abandoned",
};

export const RESULTS_STRINGS = {
  /** Shown when the run has ended but no summary has been handed over. */
  fallbackHeadline: "Run ended",
  mode: "Mode",
  runTime: "Run time",
  playerLevel: "Player level",
  kills: "Kills",
  essence: "Essence earned",
  /** `08` §8.4 step 5 names the action "Retry"; it calls `restartRun` (`08` §8.5). */
  restart: "Retry",
} as const;

export const MODE_LABELS: Readonly<Record<RunMode, string>> = {
  classic: "Classic",
  survival: "Survival",
};
