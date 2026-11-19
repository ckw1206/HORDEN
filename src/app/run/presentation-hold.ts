/**
 * `app/run/presentation-hold` — the beat between the sim reaching a phase and the overlay that
 * belongs to it appearing (`R-28.9`, `R-28.12`). L6, headless.
 *
 * The sim's pause rule is unchanged: the phase is `LEVEL_UP` or `RUN_RESULTS` the tick it
 * happens and the loop stops stepping at once. Only the picture waits: the gate says, frame by
 * frame of real time, which overlay the UI is still holding back, so the burst, the death clip and
 * the camera push-in can be seen before the screen covers them. The sim's end-of-run timing and the
 * results data are untouched.
 */

import { LEVEL_UP_BEAT_S, RUN_END_KIND, runEndBeatS } from "@/render/scene";
import type { PresentationHold } from "@/ui";

/** The session phases the gate cares about. */
export type GatePhase = string;

/** How a finished run ended, as the gate needs it: the beat is longer or shorter by outcome. */
export type GateOutcome = "victory" | "defeat";

/** The gate over one run. */
export interface PresentationGate {
  /** What is held back now. */
  readonly hold: PresentationHold;
  /**
   * Tell the gate the session phase after this frame's ticks. A new `LEVEL_UP` starts the level-up
   * hold; a new `RUN_RESULTS` starts the run-end hold for `outcome`; leaving `LEVEL_UP` clears
   * its hold. Returns `true` when the run-end hold just started (the caller cues the renderer).
   */
  observe(phase: GatePhase, outcome: () => GateOutcome): boolean;
  /**
   * Tell the gate the player has died (`R-28.14`): the defeat beat started on that tick, so the
   * run-end hold, when the session reaches `RUN_RESULTS`, only waits out what is left of it.
   */
  playerDied(): void;
  /** Advance by `dtSeconds` of real frame time. */
  step(dtSeconds: number): void;
  /** Forget everything (a new run). */
  reset(): void;
}

/** Build the gate. */
export function createPresentationGate(): PresentationGate {
  let hold: PresentationHold = "none";
  let leftS = 0;
  let last: GatePhase = "";
  /** Real seconds since the player died; `-1` while alive. */
  let sinceDeathS = -1;
  return {
    get hold(): PresentationHold {
      return hold;
    },
    observe(phase, outcome): boolean {
      const entered = phase !== last;
      last = phase;
      if (!entered) return false;
      if (phase === "LEVEL_UP") {
        hold = "level_up";
        leftS = LEVEL_UP_BEAT_S;
        return false;
      }
      if (hold === "level_up") {
        hold = "none";
        leftS = 0;
      }
      if (phase === "RUN_RESULTS") {
        const kind = outcome() === "victory" ? RUN_END_KIND.VICTORY : RUN_END_KIND.DEFEAT;
        const spent = kind === RUN_END_KIND.DEFEAT && sinceDeathS > 0 ? sinceDeathS : 0;
        leftS = Math.max(0, runEndBeatS(kind) - spent);
        hold = leftS > 0 ? "run_end" : "none";
        return true;
      }
      return false;
    },
    playerDied(): void {
      if (sinceDeathS < 0) sinceDeathS = 0;
    },
    step(dtSeconds): void {
      if (sinceDeathS >= 0 && dtSeconds > 0) sinceDeathS += dtSeconds;
      if (hold === "none" || !(dtSeconds > 0)) return;
      leftS -= dtSeconds;
      if (leftS <= 0) {
        hold = "none";
        leftS = 0;
      }
    },
    reset(): void {
      hold = "none";
      leftS = 0;
      last = "";
      sinceDeathS = -1;
    },
  };
}
