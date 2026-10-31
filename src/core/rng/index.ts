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

import type { RngStreamName } from "./names";

/** One independent PRNG instance with its own state (R-16.1). */
export interface Rng {
  /** Draw the next unsigned 32-bit value. */
  nextU32(): number;
  /** Draw a float in `[0, 1)`. */
  nextFloat(): number;
}

/** Alias for a single named stream; `core/rng`'s "RngStream" export. */
export type RngStream = Rng;

// The R-16.1 stream names and their union live in `./names`, a leaf module, so
// that `./streams` (the seeding implementation) can import the constants without
// a cycle through this barrel. This file stays their public re-export site.
export {
  STREAM_SIM,
  STREAM_COMBAT,
  STREAM_LOOT,
  STREAM_CHOICE,
  STREAM_COSMETIC,
  type RngStreamName,
} from "./names";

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

// The R-16.1 implementation: `SplitMix64` seeded per the rule's formula, one
// independent stateful stream per name (M1 Task 5). `createRngStreams` is the
// concrete factory; `RngStreamSet` adds the per-stream state surface R-16.5's
// hash (Task 6) and the dev overlay (Task 9) address.
export { createRngStreams, RNG_STREAM_NAMES, type RngStreamSet } from "./streams";
export {
  SPLITMIX64_GAMMA,
  STREAM_SEED_CONSTANT,
  streamSeed,
  splitmix64Next,
  type SplitMix64State,
} from "./splitmix64";
