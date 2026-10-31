/**
 * `core/rng` — the named streams, seeding and `RngFactory` (10-modules.md §3.2).
 *
 * Declarations only: the stream *set* and its seeding are the rulebook's
 * (R-16.1). This module owns the stream *vocabulary* — the names and their
 * count — and the types the factory returns; it does not implement a PRNG.
 * `TDD is M1's` for the algorithmic bodies (see the task brief, requirement 8).
 *
 * The stream names below are this module's definition site (§3.2 lists
 * "stream names" as core/rng's public exports), so they are declared here
 * rather than restated from R-16.1's table; the rulebook remains the source.
 */

/** One independent PRNG instance with its own state (R-16.1). */
export interface Rng {
  /** Draw the next unsigned 32-bit value. */
  nextU32(): number;
  /** Draw a float in `[0, 1)`. */
  nextFloat(): number;
}

/** Alias for a single named stream; `core/rng`'s "RngStream" export. */
export type RngStream = Rng;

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
 * The gameplay stream names, in R-16.1 index order. A fixed tuple rather than a
 * numerically-sized array: the count is the rulebook's (`RNG_STREAM_COUNT`,
 * `01` R-16.1) and is not restated as a literal here.
 */
export type RngStreamName =
  | typeof STREAM_SIM
  | typeof STREAM_COMBAT
  | typeof STREAM_LOOT
  | typeof STREAM_CHOICE
  | typeof STREAM_COSMETIC;

/** The seeded stream set, one independent `Rng` per stream name (R-16.1). */
export type RngStreams = {
  readonly [K in RngStreamName]: Rng;
};

/**
 * Builds the stream set for a run. Seeding is `SplitMix64(runSeed ^ (index ×
 * 0x9E3779B9))` per R-16.1 — the seed constant and the algorithm are the
 * rulebook's and are implemented in M1, not here.
 */
export interface RngFactory {
  create(runSeed: number): RngStreams;
}

/** The seeding PRNG function type (R-16.1). Implementation is M1's. */
export type SplitMix64 = (seed: number) => number;
