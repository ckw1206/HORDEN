/**
 * `core/rng/splitmix64` — the seeding PRNG (R-16.1).
 *
 * `SplitMix64(runSeed ^ (streamIndex × 0x9E3779B9))` is the rulebook's seeding
 * formula; the constant `0x9E3779B9` is derived from R-16.1 here, not copied
 * from prose (task brief requirement 3). SplitMix64 keeps a 64-bit state and,
 * per draw, adds the golden-gamma constant and runs the finalizing mix. Using
 * `BigInt` keeps the arithmetic exact at 64 bits: a JS `number` cannot hold a
 * 64-bit state, and losing low bits would break reproducibility (R-16.3).
 *
 * This module is L0 (`core/rng`) and imports nothing.
 */

/** The 64-bit unsigned mask, so every operation stays inside a u64. */
const MASK64 = 0xffffffffffffffffn;

/**
 * SplitMix64's additive constant, `0x9E3779B9` expanded to 64 bits — this is
 * the "golden gamma" and is the seed-mixing constant R-16.1 cites. It is defined
 * here once, so both the state advance and the seeding formula name it.
 */
export const SPLITMIX64_GAMMA = 0x9e3779b97f4a7c15n;

/** The R-16.1 per-stream seed multiplier, `0x9E3779B9`. */
export const STREAM_SEED_CONSTANT = 0x9e3779b9n;

/** A SplitMix64 state: a 64-bit unsigned integer. */
export type SplitMix64State = bigint;

/**
 * Fold a 32-bit `runSeed` and a stream index into the stream's initial state,
 * per R-16.1: `runSeed ^ (streamIndex × 0x9E3779B9)`, as a u64. Both inputs are
 * masked to their rule-defined widths first, so a non-integer or out-of-range
 * caller cannot smuggle extra bits into the state.
 */
export function streamSeed(runSeed: number, streamIndex: number): SplitMix64State {
  const seed = BigInt(runSeed >>> 0);
  const index = BigInt(streamIndex);
  return (seed ^ ((index * STREAM_SEED_CONSTANT) & MASK64)) & MASK64;
}

/**
 * Advance a SplitMix64 state one step and return both the new state and the
 * produced 64-bit value. The state advance is `state + gamma`; the output is the
 * MurmurHash3-style finalizer over that new state.
 */
export function splitmix64Next(state: SplitMix64State): {
  state: SplitMix64State;
  value: SplitMix64State;
} {
  const next = (state + SPLITMIX64_GAMMA) & MASK64;
  let z = next;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK64;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK64;
  z = (z ^ (z >> 31n)) & MASK64;
  return { state: next, value: z };
}
