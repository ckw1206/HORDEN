/**
 * `services/clock/sim-loop` — the fixed-timestep driver (10-modules.md §3.1,
 * `02` §3.1). L3, and it imports nothing above L3: it must never reach `render`,
 * `ui`, `app`, `three` or `react`, and it never reads a wall clock to advance
 * sim state (R-16.3). Time enters only as the `realDeltaSeconds` argument the
 * caller measures; the loop turns it into whole ticks.
 *
 * The loop owns exactly two pieces of state across frames: `accumulator` and
 * `alpha`. `n` is recomputed from the accumulator each frame (`02` §3.2). It
 * calls the injected `step` once per whole tick with `dtTicks = 1` (R-14.12)
 * and the same latched frame for every tick in that frame (R-14.6).
 */

import { TICKS_PER_SECOND } from "@/core/time";
import type { InputFrame } from "@/core/input";
import type { SessionPhase } from "@/core/content-enums";

/** One simulated tick is exactly `1 / TICKS_PER_SECOND` seconds (R-1.1). */
export const TICK_DURATION = 1 / TICKS_PER_SECOND;

/**
 * The sub-step clamp: at most this many ticks per frame (R-14.2). This module
 * is the value's owner — `01` R-14.2 names it and `13` §2.3/`02` §3.1 place the
 * clamp here — so the literal lives here and nowhere else.
 */
export const MAX_SUB_STEPS = 5;

/** What the loop hands `step` each tick (R-14.12). */
export interface SimLoopStepInput {
  /** Always `1`: one whole tick per call (R-14.12). */
  readonly dtTicks: number;
  /** The frame's latched input, identical for every tick in the frame (R-14.6). */
  readonly input: Readonly<InputFrame>;
}

/**
 * The per-tick callback, i.e. `stepSimulation(sim, dtTicks, inputFrame)` wrapped
 * by the composition root. The loop never knows the sim's type; it only steps.
 */
export type SimLoopStep = (dtTicks: number, input: Readonly<InputFrame>) => void;

/**
 * The session-state seam the visibilitychange policy needs (R-14.5, R-18.10).
 * The loop never writes sim state itself: it reads `phase`, and it asks the
 * session to apply the `02` §3.3 table. The accumulator half is the loop's.
 */
export interface SessionControl {
  readonly phase: SessionPhase;
  /** Apply the `02` §3.3 visibility table for a visibility change. */
  onVisibilityChange(hidden: boolean): void;
}

export interface SimLoopOptions {
  /** The per-tick callback (R-14.12). Required. */
  step: SimLoopStep;
  /**
   * Publish the render snapshot with the frame's interpolation `alpha`
   * (`02` §3.1, R-2.12). Optional: render-only, and render never feeds back.
   */
  onFrame?(alpha: number): void;
  /**
   * The session control the visibility policy drives. Optional: with none, the
   * loop still resets the accumulator on a hidden→visible edge.
   */
  session?: SessionControl;
}

/** The driver `src/app/run/` starts; render reads `alpha` from it (`02` §3.4). */
export interface SimLoop {
  /** Advance by one measured frame of real time (seconds) and run its ticks. */
  frame(realDeltaSeconds: number, input: Readonly<InputFrame>): void;
  /** Leftover real time (seconds) not yet consumed by a whole tick. */
  readonly accumulator: number;
  /** Interpolation factor in [0,1): `accumulator / TICK_DURATION` (R-2.12). */
  readonly alpha: number;
  /** Handle `visibilitychange`. `hidden` mirrors `document.hidden` (R-14.5). */
  onVisibilityChange(hidden: boolean): void;
  /** Stop stepping; a disposed loop ignores further frames. */
  dispose(): void;
}

/** The phases that `visibilitychange → hidden` forces into `PAUSED` (R-14.5). */
const VISIBILITY_FORCES_PAUSE: ReadonlySet<SessionPhase> = new Set<SessionPhase>([
  "RUN_ACTIVE",
  "BOSS_INTRO",
]);

/**
 * Build the fixed-timestep loop. `02` §3.1:
 *
 * ```
 * accumulator += realDeltaSeconds
 * n = floor(accumulator / TICK_DURATION)
 * if n > MAX_SUB_STEPS: n = MAX_SUB_STEPS; accumulator = 0   // excess DISCARDED
 * else:                 accumulator -= n * TICK_DURATION
 * for i in 0..n-1: step(1, input)
 * alpha = accumulator / TICK_DURATION
 * ```
 */
export function createSimLoop(opts: SimLoopOptions): SimLoop {
  const { step, onFrame, session } = opts;
  let accumulator = 0;
  let disposed = false;

  // The accumulator is cleared on a hidden→visible edge, and on any transition
  // out of RUN_ACTIVE/BOSS_INTRO from a visibility change (R-14.5, R-18.9).
  // Wired here rather than inside the session so the driver owns the reset.
  function resetAccumulator(): void {
    accumulator = 0;
  }

  return {
    get accumulator(): number {
      return accumulator;
    },
    get alpha(): number {
      return accumulator / TICK_DURATION;
    },

    frame(realDeltaSeconds: number, input: Readonly<InputFrame>): void {
      if (disposed) return;
      if (!Number.isFinite(realDeltaSeconds) || realDeltaSeconds < 0) {
        throw new RangeError(
          `sim-loop: frame delta must be a finite non-negative number of seconds, got ${realDeltaSeconds}`,
        );
      }

      accumulator += realDeltaSeconds;

      let n = Math.floor(accumulator / TICK_DURATION);
      if (n > MAX_SUB_STEPS) {
        // Anti-spiral-of-death: the excess is DISCARDED, never carried (R-14.2).
        n = MAX_SUB_STEPS;
        accumulator = 0;
      } else {
        accumulator -= n * TICK_DURATION;
      }

      // One latched frame for every tick in this frame (R-14.6); dtTicks = 1.
      for (let i = 0; i < n; i += 1) {
        step(1, input);
      }

      onFrame?.(accumulator / TICK_DURATION);
    },

    onVisibilityChange(hidden: boolean): void {
      if (disposed) return;
      // The session applies the phase half of `02` §3.3 (R-14.5, R-18.10); the
      // loop clears the accumulator on BOTH edges so no real time banked while
      // hidden is ever converted into ticks (R-14.5, R-14.9, R-18.9).
      session?.onVisibilityChange(hidden);
      resetAccumulator();
    },

    dispose(): void {
      disposed = true;
      resetAccumulator();
    },
  };
}

/**
 * A minimal `SessionControl` holding only the phase. The real run session FSM
 * (`sim/session`) replaces this at its milestone; this exists so the loop's
 * visibility policy (R-14.5, R-18.10) is exercisable headlessly now, and so an
 * app can adopt it directly until then.
 */
export function createSessionControl(initial: SessionPhase): SessionControl {
  let phase = initial;
  return {
    get phase(): SessionPhase {
      return phase;
    },
    onVisibilityChange(hidden: boolean): void {
      if (hidden && VISIBILITY_FORCES_PAUSE.has(phase)) phase = "PAUSED";
    },
  };
}
