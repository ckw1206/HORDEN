/**
 * `tests/harness/clock-fixture` — the manual `SimClock` every node test drives
 * (14-testing.md §3, "Fixed clock"; R-14.12, R-16.3).
 *
 * Binding rule 1: a test never depends on wall-clock time (14 §3). This fixture
 * is the structural guarantee of that rule for time: it has no wall-clock
 * source at all — `step(n)` advances the tick counter by exactly `n` whole
 * ticks and `accumulator` stays 0, because a headless test feeds whole ticks
 * (no 1/60 s leftover to accumulate, `02` §3.1). There is no `Date.now`, no
 * `performance.now` and no timer anywhere in this file, so a caller cannot
 * reach a wall clock through the fixture even by accident.
 *
 * The real L3 driver owns the fractional accumulator; this fixture is for the
 * node suite only. It is not a `Sim` dependency yet — `createSim` lands at M1.
 */

import type { SimClock } from "@/core/time";

/** A `SimClock` a test advances by whole ticks. */
export interface FixedClock extends SimClock {
  /** Advance the tick counter by exactly `n` whole ticks (n ≥ 0 integer). */
  step(n: number): void;
}

/** Options for {@link createFixedClock}. */
export interface FixedClockOptions {
  /** The tick to start at; defaults to 0. Use for a fixture resumed mid-run. */
  startTick?: number;
}

/**
 * Build the manual clock. A fractional or negative `step(n)` throws rather than
 * rounding: silently rounding would let a test writer pass seconds where ticks
 * are required and still "pass", which is exactly the wall-clock dependence
 * 14 §3 forbids.
 */
export function createFixedClock(opts: FixedClockOptions = {}): FixedClock {
  const startTick = opts.startTick ?? 0;
  if (!Number.isInteger(startTick) || startTick < 0) {
    throw new RangeError(`fixed clock: startTick must be a non-negative integer, got ${startTick}`);
  }

  let tick = startTick;
  let accumulator = 0;

  return {
    get tick(): number {
      return tick;
    },
    get accumulator(): number {
      return accumulator;
    },
    step(n: number): void {
      if (!Number.isInteger(n) || n < 0) {
        throw new RangeError(`fixed clock: step must advance whole non-negative ticks, got ${n}`);
      }
      tick += n;
      // Whole ticks leave no leftover: the accumulator is dead by construction.
      accumulator = 0;
    },
  };
}
