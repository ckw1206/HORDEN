/**
 * `sim/progression/level-up` — the `R-9.8` level-up state machine (`05` §3).
 *
 * The flow is a sub-FSM nested inside the run session FSM (R-1.14). It is entered
 * from `RUN_ACTIVE` when a threshold has been crossed, drives the session into
 * `LEVEL_UP` (R-1.14), and returns to `RUN_ACTIVE` when the queue is spent:
 *
 * ```
 * LU_IDLE --threshold crossed (pendingLevelCount>0, RUN_ACTIVE)--> LU_GRACE
 * LU_GRACE --grace elapsed (LEVEL_UP_GRACE_TICKS)--> LU_PRESENT
 * LU_PRESENT --candidate selected--> LU_APPLY
 * LU_APPLY --effect + recompute done (1 tick)--> LU_EXIT
 * LU_EXIT --pendingLevelCount>0--> LU_PRESENT
 * LU_EXIT --pendingLevelCount==0--> LU_IDLE (RUN_ACTIVE)
 * any --death--> discard (R-9.13)
 * ```
 *
 * **No boss special case (R-9.12).** The FSM reads only the queue depth and the
 * session phase; there is no branch on any boss state, which is exactly what
 * `R-9.12` requires ("the boss is frozen per R-14.4 like everything else. No
 * special case").
 *
 * **What this module does not own.** The offer generation is `R-9.9` and lives in
 * `sim/upgrades` (T44); this FSM calls it through {@link LevelUpContext.generateOffers}
 * at the end of grace (`05` §3.3) rather than re-implementing the draw. The
 * per-category mutation is `R-10.11` (`sim/upgrades/apply`), reached through
 * {@link LevelUpContext.applySelection}. This keeps the rules at one owner each.
 *
 * Determinism (`AGENTS.md` §4): integer counters and the injected offer generator
 * — no wall clock, no unseeded randomness, no allocation.
 */

import type { RunProgression } from "./run-progression";
import { LEVEL_UP_GRACE_TICKS } from "./constants";

/**
 * The seams the FSM needs from its host: the session phase read/write and the
 * two rule owners it calls (offer generation and application). Injected so the
 * transitions are testable without a `Sim`.
 */
export interface LevelUpContext {
  /** Read the current session phase (R-1.14). */
  getPhase():
    | "BOOTSTRAP"
    | "RUN_ACTIVE"
    | "LEVEL_UP"
    | "PAUSED"
    | "BOSS_INTRO"
    | "REGION_TRANSITION"
    | "RUN_RESULTS";
  /** Set the session phase (R-1.14). */
  setPhase(
    phase:
      | "BOOTSTRAP"
      | "RUN_ACTIVE"
      | "LEVEL_UP"
      | "PAUSED"
      | "BOSS_INTRO"
      | "REGION_TRANSITION"
      | "RUN_RESULTS",
  ): void;
  /**
   * `R-9.9` — generate the offer screen for `run`'s current level and return the
   * candidate count (`05` §4.2, `04` §8.2 owns the algorithm). Called once, at
   * the end of grace.
   */
  generateOffers(run: RunProgression): readonly unknown[];
  /**
   * `R-10.11` — apply the selected candidate (`sim/upgrades/apply`), or the
   * `R-9.10` skip award. Called once, during `LU_APPLY`.
   */
  applySelection?(run: RunProgression): void;
}

/**
 * Advance the level-up FSM by one tick (`R-9.8`). The caller invokes this each
 * fixed step (the registered `LevelUpSystem` does). A no-op in every state but
 * the ones with a timed transition.
 */
export function advanceLevelUpFsm(run: RunProgression, ctx: LevelUpContext): void {
  if (run.levelUpState === "LU_IDLE") {
    // R-9.8 entry: a pending level while the run is active enters LEVEL_UP.
    if (run.pendingLevelCount > 0 && ctx.getPhase() === "RUN_ACTIVE") {
      run.levelUpState = "LU_GRACE";
      run.graceTicksElapsed = 0;
      ctx.setPhase("LEVEL_UP");
    }
    return;
  }

  if (run.levelUpState === "LU_GRACE") {
    run.graceTicksElapsed += 1;
    if (run.graceTicksElapsed >= LEVEL_UP_GRACE_TICKS) {
      // 05 §3.3: offers are generated at the END of grace, so the pool reflects
      // any state change (an incoming kill) that happened during grace.
      ctx.generateOffers(run);
      run.levelUpState = "LU_PRESENT";
    }
    return;
  }

  if (run.levelUpState === "LU_APPLY") {
    // LU_APPLY lasts one tick: apply the selection, then exit (05 §3.3).
    ctx.applySelection?.(run);
    run.levelUpState = "LU_EXIT";
    return;
  }

  if (run.levelUpState === "LU_EXIT") {
    run.pendingLevelCount -= 1;
    if (run.pendingLevelCount > 0) {
      // A queued multi-level returns to LU_PRESENT immediately; grace does not
      // re-run (05 §3.3).
      ctx.generateOffers(run);
      run.levelUpState = "LU_PRESENT";
    } else {
      run.levelUpState = "LU_IDLE";
      run.graceTicksElapsed = 0;
      ctx.setPhase("RUN_ACTIVE");
    }
    return;
  }

  // LU_PRESENT: frozen, awaiting a selection delivered by the UI projection
  // (05 §3.4). The FSM does nothing here.
}
