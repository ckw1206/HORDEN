/**
 * `render/scene/hit-pause` — the hit-pause timer of `R-28.8`. L4, headless.
 *
 * A short hold of the picture on a heavy moment: the renderer asks {@link HitPause.held} once a
 * frame and, while it is `true`, draws the last frame's instances again with its animation and
 * interpolation clocks held. The timer runs on real frame time handed to {@link HitPause.advance},
 * never on the sim's tick, and the sim is never paused by it. A pause cannot start within
 * `HIT_PAUSE_COOLDOWN_S` of the last start, and a longer request during a pause lengthens it, so a
 * horde of critical kills cannot stall the picture. Off entirely under `reduceMotion`.
 */

import { HIT_PAUSE_COOLDOWN_S } from "./scene-config";

/** The hit-pause timer. */
export interface HitPause {
  /** Whether this frame is held: a pause was left at the start of the frame. */
  readonly held: boolean;
  /** Seconds of pause left after the last {@link HitPause.advance}. */
  readonly leftS: number;
  /** Ask for a pause of `durationS`; returns whether one started or was lengthened. */
  request(durationS: number): boolean;
  /** Begin a frame of `dtSeconds` real time: decides {@link HitPause.held}, then runs the timer down. */
  advance(dtSeconds: number): void;
  /** Turn the whole effect on or off; off drops a pause in progress. */
  setEnabled(enabled: boolean): void;
  /** Forget the pause and the cooldown (a new run). */
  reset(): void;
}

/** Build a timer. */
export function createHitPause(): HitPause {
  // [clock, left, lastStart, held]: typed so a frame writes no boxed double.
  const t = new Float64Array(4);
  const CLOCK = 0;
  const LEFT = 1;
  const LAST = 2;
  const HELD = 3;
  t[LAST] = -1e9;
  let enabled = true;
  return {
    get held(): boolean {
      return t[HELD] === 1;
    },
    get leftS(): number {
      return t[LEFT]!;
    },
    request(durationS: number): boolean {
      if (!enabled || !(durationS > 0)) return false;
      if (t[LEFT]! > 0) {
        if (durationS <= t[LEFT]!) return false;
        t[LEFT] = durationS;
        return true;
      }
      if (t[CLOCK]! - t[LAST]! < HIT_PAUSE_COOLDOWN_S) return false;
      t[LAST] = t[CLOCK]!;
      t[LEFT] = durationS;
      return true;
    },
    advance(dtSeconds: number): void {
      const dt = dtSeconds > 0 && Number.isFinite(dtSeconds) ? dtSeconds : 0;
      t[CLOCK] = t[CLOCK]! + dt;
      if (t[LEFT]! > 0) {
        t[HELD] = 1;
        t[LEFT] = Math.max(0, t[LEFT]! - dt);
      } else {
        t[HELD] = 0;
      }
    },
    setEnabled(next: boolean): void {
      enabled = next;
      if (!next) {
        t[LEFT] = 0;
        t[HELD] = 0;
      }
    },
    reset(): void {
      t.fill(0);
      t[LAST] = -1e9;
    },
  };
}
