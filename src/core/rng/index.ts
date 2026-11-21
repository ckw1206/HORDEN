/**
 * `core/rng` — the named streams, seeding and `RngFactory` (10-modules.md §3.1).
 *
 * The stream *set* and its seeding are the rulebook's (R-16.1). This barrel
 * owns the stream *vocabulary* — the names and their count — the `Rng` type M0
 * froze, and the types the factory returns. The R-16.1 implementation
 * (`SplitMix64` plus one independent stateful stream per name) lives in
 * `./streams` and `./splitmix64` and re-exported here, so `@/core/rng` remains
 * the single public entrypoint. The names are declared in the leaf `./names`
 * and `Rng` in the leaf `./types` so the implementation avoids an
 * `index → streams → index` cycle (the architecture test's IR-8 is a cycle
 * check over every edge, type-only imports included).
 */

import type { RngStreamName } from "./names";
import type { Rng } from "./types";

// The `Rng` contract M0 froze lives in `./types`, a leaf, so `./streams` can
// import it without a barrel cycle. Re-exported here unchanged (no second
// declaration — task brief requirement 6).
export { type Rng, type RngStream } from "./types";

// The R-16.1 stream names and their union live in `./names`, a leaf module, so
// that `./streams` (the seeding implementation) can import the constants without
// a cycle through this barrel. This file stays their public re-export site.
export {
  STREAM_SIM,
  STREAM_COMBAT,
  STREAM_LOOT,
  STREAM_CHOICE,
  STREAM_COSMETIC,
  STREAM_EVENT,
  STREAM_GEAR,
  STREAM_FIND,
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
// independent stateful stream per name. `createRngStreams` is the
// concrete factory; `RngStreamSet` adds the per-stream state surface R-16.5's
// hash and the dev overlay address.
export { createRngStreams, RNG_STREAM_COUNT, RNG_STREAM_NAMES, type RngStreamSet } from "./streams";
export {
  SPLITMIX64_GAMMA,
  STREAM_SEED_CONSTANT,
  streamSeed,
  splitmix64Next,
  type SplitMix64State,
} from "./splitmix64";
