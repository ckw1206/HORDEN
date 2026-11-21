/**
 * `core/rng/streams` — the named streams of R-16.1, each an independent PRNG
 * instance with its own state (task brief requirement 2). This is not one
 * generator with offsets: each stream owns a private `SplitMix64` state closure,
 * so a draw on one cannot move another (R-16.2).
 *
 * Consumer class per stream (R-16.2 — one class per stream; never merge
 * streams "to save memory"). The owners are R-16.1's and 02 §7.1's, not this
 * module's, and are repeated here only as the required ownership comment:
 *
 *   - `STREAM_SIM`      — spawn placement, AI think jitter, arena mechanics.
 *   - `STREAM_COMBAT`   — crit rolls, status-proc rolls, projectile jitter.
 *   - `STREAM_LOOT`     — drop counts, essence/heal drops, orb value variation.
 *   - `STREAM_CHOICE`   — upgrade draw, rarity walking, rerolls.
 *   - `STREAM_COSMETIC` — VFX/audio jitter; excluded from the state hash.
 *   - `STREAM_EVENT`    — the round-event pick and the placement and rolls inside
 *                         round-event effects (R-19.4).
 *   - `STREAM_GEAR`     — every loot draw: chance, rarity, slot, affix, quality, scatter and the
 *                         kill-gold roll (R-23.13).
 *   - `STREAM_FIND`     — the Lodestone and Mending Sigil rolls (R-23.33).
 *
 * L0 (`core/rng`): this module imports only its sibling `splitmix64`.
 */

import type { Rng } from "./types";
import {
  STREAM_CHOICE,
  STREAM_COMBAT,
  STREAM_COSMETIC,
  STREAM_EVENT,
  STREAM_FIND,
  STREAM_GEAR,
  STREAM_LOOT,
  STREAM_SIM,
  type RngStreamName,
} from "./names";
import { splitmix64Next, streamSeed, type SplitMix64State } from "./splitmix64";

/**
 * The R-16.1 stream names in index order. Built from the name constants
 * `core/rng` owns, so the count is derived from the declaration site rather
 * than restated as a literal (R-16.1 owns the count).
 */
export const RNG_STREAM_NAMES: readonly RngStreamName[] = [
  STREAM_SIM,
  STREAM_COMBAT,
  STREAM_LOOT,
  STREAM_CHOICE,
  STREAM_COSMETIC,
  STREAM_EVENT,
  STREAM_GEAR,
  STREAM_FIND,
];

/**
 * The number of streams (R-16.1). Derived from the name list `core/rng` owns, so the
 * count and the list cannot disagree. Index order is append-only: streams 0-4 keep
 * their indices and therefore their seeds when a stream is appended.
 */
export const RNG_STREAM_COUNT: number = RNG_STREAM_NAMES.length;

/**
 * The stream set plus the per-stream state surface R-16.5's hash and
 * the dev overlay need. It *is* an `RngStreams` (the named `Rng`
 * members) and adds the index-addressed state peek/rewind. State is a 64-bit
 * unsigned integer, addressed by R-16.1 index.
 */
export type RngStreamSet = {
  readonly [K in RngStreamName]: Rng;
} & {
  /** The 64-bit state of stream `name`, without advancing it (R-16.5). */
  peekState(name: RngStreamName): SplitMix64State;
  /** Set stream `name`'s state to `s`; the next draw is then exact (14 §3). */
  setState(name: RngStreamName, s: SplitMix64State): void;
};

/** One stream: the public `Rng` draw surface plus its private state cell. */
function makeStream(initial: SplitMix64State): {
  rng: Rng;
  peek: () => SplitMix64State;
  set: (s: SplitMix64State) => void;
} {
  let state = initial;
  const draw = (): bigint => {
    const step = splitmix64Next(state);
    state = step.state;
    return step.value;
  };
  return {
    rng: {
      nextU32(): number {
        return Number(draw() & 0xffffffffn);
      },
      nextFloat(): number {
        // 53 significant bits scaled into [0, 1); never reaches 1.
        return Number(draw() >> 11n) / 2 ** 53;
      },
    },
    peek: () => state,
    set: (s: SplitMix64State) => {
      state = s;
    },
  };
}

/**
 * Build the named streams for a run, each seeded from `runSeed` by the
 * R-16.1 formula `SplitMix64(runSeed ^ (index × 0x9E3779B9))`. Pure: the same
 * `runSeed` yields identical stream states (task brief requirement 7). No
 * module-global state is read, so two sets in one process are independent
 * (`02` §2.3).
 */
export function createRngStreams(runSeed: number): RngStreamSet {
  const streams = RNG_STREAM_NAMES.map((_, i) => makeStream(streamSeed(runSeed, i)));

  const byName = {} as Record<RngStreamName, ReturnType<typeof makeStream>>;
  RNG_STREAM_NAMES.forEach((name, i) => {
    byName[name] = streams[i]!;
  });

  const set = {} as Record<RngStreamName, Rng>;
  for (const name of RNG_STREAM_NAMES) {
    set[name] = byName[name]!.rng;
  }

  return {
    ...set,
    peekState(name: RngStreamName): SplitMix64State {
      return byName[name]!.peek();
    },
    setState(name: RngStreamName, s: SplitMix64State): void {
      byName[name]!.set(s);
    },
  };
}
