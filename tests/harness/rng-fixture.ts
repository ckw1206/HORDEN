/**
 * `tests/harness/rng-fixture` — the pinned-seed RNG every node test draws from
 * (14-testing.md §3, "Deterministic RNG fixture"; R-16.1, R-16.2).
 *
 * Binding rule 2: a test never depends on unseeded randomness (14 §3). The
 * structural guarantee is that this module exposes no zero-argument "make me an
 * RNG" factory: a stream can only come from an explicit {@link PINNED_STATE} or
 * an explicit `runSeed`. `peekState(i)`/`setState(i, s)` let a test assert an
 * exact draw and then rewind to it.
 *
 * The PRNG here is a **fixture-local** deterministic generator, not the sim's
 * seeding algorithm: `SplitMix64` and the stream-seed mixing are R-16.1 and are
 * implemented in `core/rng` at M1, which does not exist yet. What this fixture
 * guarantees today is the property the tests rely on — same state in, same
 * draw out, streams independent — and it will be re-pointed at the real
 * `RngFactory` when M1 lands it. It is deliberately *not* exported as a
 * production PRNG.
 *
 * Index order is R-16.1's: the ordered name list below is built from the
 * stream-name constants `core/rng` declares, so the count is derived from the
 * declaration site and no rulebook number is restated here.
 */

import {
  STREAM_CHOICE,
  STREAM_COMBAT,
  STREAM_COSMETIC,
  STREAM_EVENT,
  STREAM_LOOT,
  STREAM_SIM,
  type Rng,
  type RngStreamName,
} from "@/core/rng";

/**
 * The gameplay stream names in R-16.1 index order. Derived from the constants
 * `core/rng` owns; the array length is the stream count, not a copied literal.
 */
export const RNG_STREAM_NAMES: readonly RngStreamName[] = [
  STREAM_SIM,
  STREAM_COMBAT,
  STREAM_LOOT,
  STREAM_CHOICE,
  STREAM_COSMETIC,
  STREAM_EVENT,
];

/** The stream count, read from the declaration site rather than restated. */
export const RNG_STREAM_COUNT = RNG_STREAM_NAMES.length;

/**
 * A pinned starting state. Chosen to be non-zero and odd so the mixing below
 * never collapses to a fixed point; its value is arbitrary but **fixed**, and
 * a test asserting an exact draw must pin to a value it names explicitly.
 */
export const PINNED_STATE = 0x9e3779b97f4a7c15n;

/** A state value: a 64-bit unsigned integer. */
export type RngState = bigint;

/**
 * The fixture's RNG surface: the `Rng` contract (`nextU32`, `nextFloat`) plus
 * the state peek/rewind 14 §3 requires of the fixture.
 */
export interface RngFixture extends Rng {
  /** The current state of stream `i` (R-16.1 index), without advancing it. */
  peekState(i: number): RngState;
  /** Set stream `i`'s state to `s`, so the next draw is exactly reproducible. */
  setState(i: number, s: RngState): void;
}

/**
 * SplitMix64's mixing step (public-domain algorithm); used here purely as a
 * fixture-local deterministic generator, not as the sim's R-16.1 seeding.
 */
function mix64(state: RngState): { next: RngState; value: bigint } {
  const MASK = 0xffffffffffffffffn;
  const next = (state + 0x9e3779b97f4a7c15n) & MASK;
  let z = next;
  z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK;
  z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK;
  z = z ^ (z >> 31n);
  return { next, value: z };
}

/**
 * Build one independent stream from a fixed state. Two fixtures built from the
 * same state draw the same sequence; streams never share the `mix64` closure.
 */
function makeStream(initial: RngState): {
  stream: Rng;
  peek: () => RngState;
  set: (s: RngState) => void;
} {
  let state = initial;
  const stream: Rng = {
    nextU32(): number {
      const { next, value } = mix64(state);
      state = next;
      return Number(value & 0xffffffffn);
    },
    nextFloat(): number {
      const { next, value } = mix64(state);
      state = next;
      // 53 significant bits scaled into [0, 1) — never reaches 1.
      return Number(value >> 11n) / 2 ** 53;
    },
  };
  return {
    stream,
    peek: () => state,
    set: (s: RngState) => {
      state = s;
    },
  };
}

function assertStreamIndex(i: number): void {
  if (!Number.isInteger(i) || i < 0 || i >= RNG_STREAM_COUNT) {
    throw new RangeError(
      `rng fixture: stream index ${i} out of range [0, ${RNG_STREAM_COUNT - 1}] (R-16.1)`,
    );
  }
}

/**
 * Build the stream set, every stream pinned to `state` (or to the same state
 * off-set per stream, so stream 0 and stream 1 differ). Pass an explicit state;
 * there is no default, so no test can accidentally draw from an unseeded stream.
 */
export function createRngFixture(state: RngState): RngFixture {
  const streams = RNG_STREAM_NAMES.map((_, i) => makeStream(state + BigInt(i)));

  return {
    nextU32(): number {
      return streams[0]!.stream.nextU32();
    },
    nextFloat(): number {
      return streams[0]!.stream.nextFloat();
    },
    peekState(i: number): RngState {
      assertStreamIndex(i);
      return streams[i]!.peek();
    },
    setState(i: number, s: RngState): void {
      assertStreamIndex(i);
      streams[i]!.set(s);
    },
  };
}
