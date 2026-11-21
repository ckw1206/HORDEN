/**
 * `core/rng/names` — the R-16.1 stream vocabulary, a leaf module.
 *
 * These names are `core/rng`'s definition site (`10-modules.md` §3.1: `core/rng` owns
 * the named streams), so they are declared here and
 * re-exported by the barrel rather than restated from R-16.1's table; the
 * rulebook remains the source. Keeping them in a leaf module lets `./streams`
 * import the constants without a cycle through the `./index` barrel.
 */

/** Stream name for spawn placement, AI think jitter and arena mechanics (R-16.1, index 0). */
export const STREAM_SIM = "STREAM_SIM";
/** Stream name for crit rolls, status-proc rolls and projectile jitter (R-16.1, index 1). */
export const STREAM_COMBAT = "STREAM_COMBAT";
/** Stream name for drop counts, essence/heal drops and orb value variation (R-16.1, index 2). */
export const STREAM_LOOT = "STREAM_LOOT";
/** Stream name for upgrade draw, rarity walking and rerolls (R-16.1, index 3). */
export const STREAM_CHOICE = "STREAM_CHOICE";
/** Stream name for VFX/audio jitter, excluded from the state hash (R-16.1, index 4). */
export const STREAM_COSMETIC = "STREAM_COSMETIC";

/**
 * Stream name for the round-event draw and the placement and rolls inside round-event
 * effects (R-16.1 index 5, R-19.4). Appended after the cosmetic stream so the indices
 * and seeds of streams 0-4 never move.
 */
export const STREAM_EVENT = "STREAM_EVENT";

/** `R-23.13` — stream index 6: the loot system's draws. */
export const STREAM_GEAR = "STREAM_GEAR";

/**
 * `R-23.33` — stream index 7: the Lodestone (`R-23.29`) and Mending Sigil (`R-23.31`) rolls,
 * apart from `STREAM_GEAR` so a find roll moves no gear, gold or material draw.
 */
export const STREAM_FIND = "STREAM_FIND";

/**
 * The stream names, in R-16.1 index order. A fixed union rather than a
 * numerically-sized array: the count is the rulebook's (`RNG_STREAM_COUNT`,
 * `01` R-16.1) and is not restated as a literal here.
 */
export type RngStreamName =
  | typeof STREAM_SIM
  | typeof STREAM_COMBAT
  | typeof STREAM_LOOT
  | typeof STREAM_CHOICE
  | typeof STREAM_COSMETIC
  | typeof STREAM_EVENT
  | typeof STREAM_GEAR
  | typeof STREAM_FIND;
