/**
 * `tests/harness/tick-assert` — tick-count and phase-timing assertions
 * (14-testing.md §3, "Tick-count assertion helper"; R-1.1, R-14.3).
 *
 * Every duration here is expressed in **ticks**, and any seconds-to-ticks
 * conversion delegates to `core/time`'s `secondsToTicks` (R-1.1). A test can
 * therefore write a boundary assertion in ticks and never in wall time —
 * binding rule 1, enforced at the assertion's own API.
 *
 * The steppers and phase readers these helpers take are the minimal seams a
 * test drives; the real `Sim` (`createSim`) does not exist until M1, so none of
 * these helpers import it. They operate on a `{ step(n) }` shape the harness can
 * satisfy today and `makeSim` will satisfy at M1.
 */

import { secondsToTicks } from "@/core/time";
import type { EventKind, GameEvent } from "@/core/events";

/** The minimal stepping seam these helpers advance (a `Sim` satisfies it). */
export interface TickStepper {
  /** Advance `n` whole ticks. */
  step(n: number): void;
}

/** A readable current phase; a `Sim`'s session-phase accessor satisfies it. */
export interface PhaseReader<TPhase extends string = string> {
  readonly phase: TPhase;
}

/** Convert seconds to whole ticks via `core/time` (R-1.1) — never a local rate. */
export function secondsToTickConst(seconds: number): number {
  return secondsToTicks(seconds);
}

/**
 * Advance one whole tick at a time until `predicate` holds, and return how many
 * ticks that took. Fails if it does not hold within `maxTicks`, so a helper can
 * never hang a suite on a predicate that never fires.
 */
export function expectTicksUntil(
  stepper: TickStepper,
  predicate: () => boolean,
  maxTicks: number,
): number {
  for (let elapsed = 0; elapsed <= maxTicks; elapsed++) {
    if (predicate()) {
      return elapsed;
    }
    if (elapsed === maxTicks) {
      break;
    }
    stepper.step(1);
  }
  throw new Error(`expected the predicate to hold within ${maxTicks} ticks, but it never did`);
}

/**
 * Assert that `phase` holds for exactly `n` ticks, stepping one tick at a time
 * and checking the reader still reports it before each advance.
 */
export function expectPhaseForTicks<P extends string>(
  stepper: TickStepper,
  reader: PhaseReader<P>,
  phase: P,
  n: number,
): void {
  for (let elapsed = 0; elapsed < n; elapsed++) {
    if (reader.phase !== phase) {
      throw new Error(`expected phase "${phase}" for ${n} ticks, left it after ${elapsed}`);
    }
    stepper.step(1);
  }
  if (reader.phase !== phase) {
    throw new Error(`expected phase "${phase}" to hold for all ${n} ticks`);
  }
}

/**
 * Count the events of `kind` in a completed tick buffer (`02` §8.3). This is
 * §3's `expectFired(events, kind)`; it returns the count so the caller asserts
 * the expected value rather than the helper hiding it.
 */
export function countEvents(events: readonly GameEvent[], kind: EventKind): number {
  let n = 0;
  for (const e of events) {
    if (e.kind === kind) {
      n++;
    }
  }
  return n;
}
