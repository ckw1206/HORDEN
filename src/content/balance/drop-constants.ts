/**
 * `content/balance/drop-constants` — the single declaration site for the drop-presentation
 * constants of `R-24.8` (beam heights) and `R-24.10` (gold pickup tiers and sizes). They sit
 * in L1 because `sim/snapshot` reads the gold tier thresholds to pick a pickup's lane and
 * `render` reads the sizes and beam heights, and both import downward.
 */

/** `R-24.10` `GOLD_TIER_MEDIUM`: a gold pickup below this amount is a single coin. */
export const GOLD_TIER_MEDIUM = 5;
/** `R-24.10` `GOLD_TIER_LARGE`: below this amount (and from `GOLD_TIER_MEDIUM`) a pouch, else a heap. */
export const GOLD_TIER_LARGE = 25;
/** `R-24.10` `GOLD_PICKUP_SCALE`: small / medium / large. */
export const GOLD_PICKUP_SCALE: readonly number[] = [1.0, 1.4, 1.9];

/** `R-24.8` `DROP_BEAM_RARE_M`: a Rare drop's light beam, metres. */
export const DROP_BEAM_RARE_M = 1.5;
/** `R-24.8` `DROP_BEAM_EPIC_M`: an Epic drop's light beam, metres. */
export const DROP_BEAM_EPIC_M = 3.0;
/** `R-24.8` `DROP_BEAM_ULTIMATE_M`: an Ultimate drop's light beam, metres. */
export const DROP_BEAM_ULTIMATE_M = 5.0;
