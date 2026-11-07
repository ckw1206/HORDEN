/**
 * `sim/upgrades/constants` — the `R-10.3`/`R-10.4`/`R-10.13` numbers the offer
 * generator reads, each cited to the rulebook ID that owns it.
 *
 * **Why here, and why once.** `01-core-rules.md` owns these values and names no
 * module path. The level caps already live in `content/upgrades/constants.ts`,
 * whose own doc note places balance constants in `content/balance` — a module
 * that does not exist. Rather than
 * restate a rulebook number at a second site, the rarity-weight numbers are
 * declared exactly once, here, so there is a single definition site
 * (`AGENTS.md` §1: design prose cites the ID; it never restates the number).
 * The eventual home is `content/balance`.
 */

/** `R-10.3` — the Common tier's base weight `w_c`; not modified by fortune (`R-10.4`). */
export const RARITY_BASE_COMMON = 60;

/** `R-10.3` — the Rare tier's base weight `w_r`. */
export const RARITY_BASE_RARE = 25;

/** `R-10.3` — the Epic tier's base weight `w_e`. */
export const RARITY_BASE_EPIC = 12;

/** `R-10.3` — the Legendary tier's base weight `w_l`. */
export const RARITY_BASE_LEGENDARY = 3;

/** `R-10.3` — the Rare tier's level term (`+ 0.20 × L`). */
export const RARITY_LEVEL_RARE = 0.2;

/** `R-10.3` — the Epic tier's level term (`+ 0.10 × L`). */
export const RARITY_LEVEL_EPIC = 0.1;

/** `R-10.3` — the Legendary tier's level term (`+ 0.05 × L`). */
export const RARITY_LEVEL_LEGENDARY = 0.05;

/** `R-10.4` — the coefficient of `fortune` in the non-common weight multiplier. */
export const FORTUNE_WEIGHT_COEF = 0.1;

/** `R-10.13` — the multiplier a synergy-tag match applies before normalization. */
export const SYNERGY_WEIGHT_MULT = 1.5;

/** `R-9.8` — the number of candidate cards a screen presents. */
export const CHOICE_COUNT = 3;

/**
 * `R-19.9` — the multiplier applied to every non-common tier weight of a
 * round-end offer, after fortune (`R-10.4`) and before normalising.
 */
export const ROUND_CHOICE_NONCOMMON_WEIGHT_MULT = 1.5;
