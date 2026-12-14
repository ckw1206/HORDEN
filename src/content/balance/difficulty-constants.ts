/**
 * `content/balance/difficulty-constants` — the **single declaration site** for
 * `R-11.5`'s difficulty constants (L1).
 *
 * **Why this file exists.** `R-11.5` fixes `SPAWN_RAMP_TIME_S`, the three
 * setting multipliers, and the `[DIFFICULTY_MIN, DIFFICULTY_MAX]` clamp. The
 * formula that reads them lives in `sim/spawn/difficulty.ts` (`R-13.3`: there is
 * exactly one `D` in the repo), but the *weights* are balance data and belong to
 * L1 `content` (`10` §2.1 puts balance tables in L1; `content/balance` is that
 * module, `10` §3.1). Keeping the values here is
 * what lets `sim` read them downward without carrying content numbers
 * (`AGENTS.md` §3).
 *
 * **Names are the rulebook's own**, so a grep for `SPAWN_RAMP_TIME_S` finds this
 * site. Each doc comment names its `R-*` so a reader can diff the value against
 * `01-core-rules.md` in one step. **Values are the rulebook's and must not be
 * changed** (`AGENTS.md` §4).
 */

/**
 * `R-11.5` — the time-ramp horizon in seconds. The `t / SPAWN_RAMP_TIME_S` term
 * reaches `2.0` at this elapsed run time; `t` is `runTimeS` (`R-1.15`).
 */
export const SPAWN_RAMP_TIME_S = 120.0;

/** `R-11.5` — the Easy setting's multiplier on `D`. */
export const DIFFICULTY_SETTING_MULT_EASY = 0.5;

/** `R-11.5` — the Normal setting's multiplier on `D`. */
export const DIFFICULTY_SETTING_MULT_NORMAL = 1.0;

/** `R-11.5` — the Hard setting's multiplier on `D`. */
export const DIFFICULTY_SETTING_MULT_HARD = 1.25;

/**
 * `R-11.5` — the lower clamp on `D`. Reached at run start on Easy
 * (`0.8 × 1.0 × 1.0 × 0.8`-shaped inputs), so the clamp is live and not
 * decorative.
 */
export const DIFFICULTY_MIN = 0.8;

/**
 * `R-11.5` — the upper clamp on `D` in Classic. Survival has none (`R-18.19`, D-711):
 * its `D` keeps rising with run time for as long as the run lasts.
 */
export const DIFFICULTY_MAX = 6.0;

/**
 * The `R-11.5` difficulty settings, in the rulebook's table order (Easy, Normal,
 * Hard).
 *
 * A closed set fixed by rule, so it is declared once here and imported by the
 * `D` formula. The member strings are the rulebook's own vocabulary; the
 * run-selection surface that writes one is a later milestone's.
 */
export const DIFFICULTY_SETTINGS = ["easy", "normal", "hard"] as const;

/** The `R-11.5` difficulty-setting union, derived from the settings list. */
export type DifficultySetting = (typeof DIFFICULTY_SETTINGS)[number];

/**
 * `R-11.25` — the highest Normal win rate of the play bot's whole Classic runs without a build.
 * A calibration target that tests and the balance probe measure against; the sim never reads it.
 */
export const DIFFICULTY_TARGET_NOBUILD_WIN_MAX = 0.1;

/** `R-11.25` — the lowest Normal win rate with the mid build. */
export const DIFFICULTY_TARGET_MIDBUILD_WIN_MIN = 0.25;

/** `R-11.25` — the highest Normal win rate with the mid build. */
export const DIFFICULTY_TARGET_MIDBUILD_WIN_MAX = 0.5;

/** `R-11.25` — the lowest Easy win rate without a build. */
export const DIFFICULTY_TARGET_EASY_NOBUILD_WIN_MIN = 0.25;

/** `R-11.25` — the highest Easy win rate without a build. */
export const DIFFICULTY_TARGET_EASY_NOBUILD_WIN_MAX = 0.5;

/**
 * `R-11.25` — the least each challenge lowers the Normal mid-build win rate, paired by seed with
 * the same seeds played without it.
 */
export const CHALLENGE_WIN_DROP_MIN = 0.1;
