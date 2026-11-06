/**
 * `core/time` — tick constants and conversion (10-modules.md §3.1).
 * The tick rate is derived from R-1.1; the value lives here, never restated.
 */

/** Simulation tick rate: exactly `1 / TICKS_PER_SECOND` seconds per tick (R-1.1). */
export const TICKS_PER_SECOND = 60;

/**
 * The fixed-timestep clock. `tick` is the integer tick counter; `accumulator`
 * is the leftover real time (seconds) not yet consumed by a whole tick
 * (`02` §3.1). The accumulator lives in the L3 driver, not in sim state.
 */
export interface SimClock {
  readonly tick: number;
  readonly accumulator: number;
}

/** Alias for `SimClock`; the clock abstraction named by the design plan. */
export type Clock = SimClock;

/** Convert a duration in seconds to whole ticks, rounded to nearest (R-1.1). */
export function secondsToTicks(seconds: number): number {
  return Math.round(seconds * TICKS_PER_SECOND);
}
