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
 * LU_EXIT --pendingLevelCount==0, round choice pending--> LU_PRESENT (R-19.10)
 * LU_EXIT --pendingLevelCount==0--> LU_IDLE (RUN_ACTIVE)
 * LU_IDLE --round choice pending, pendingLevelCount==0--> LU_PRESENT (R-19.10, no grace)
 * any --death--> discard (R-9.13, R-19.11)
 * ```
 *
 * **No boss special case (R-9.12).** The FSM reads only the queue depth and the
 * session phase; there is no branch on any boss state, which is exactly what
 * `R-9.12` requires ("the boss is frozen per R-14.4 like everything else. No
 * special case").
 *
 * **What this module does not own.** The offer generation is `R-9.9` and lives in
 * `sim/upgrades`; this FSM calls it through {@link LevelUpContext.generateOffers}
 * at the end of grace (`05` §3.3) rather than re-implementing the draw. The
 * per-category mutation is `R-10.11` (`sim/upgrades/apply`), reached through
 * {@link LevelUpContext.applySelection}. This keeps the rules at one owner each.
 *
 * **The selection source.** No input path reaches this FSM yet — the
 * L3 input service and `R-9.10`'s reroll/banish/skip are later milestones. The
 * seam is therefore explicit and named: {@link RunProgression.pendingLevelUpSelection}
 * is written by `deliverLevelUpSelection` (`run-progression.ts`) and read here at
 * `LU_APPLY`. That is a stated, tested contract, not a fabricated input system.
 *
 * **`applySelection` is required, not optional.** An optional hook
 * with a `?.` call site cannot fail; its absence is a silent no-op. Required, a
 * context that omits it does not compile. The legitimate `R-9.13` discard is
 * modelled as a {@link LevelUpSelection} case the caller must handle, so
 * "required" means "the caller must decide", not "an upgrade always applies".
 *
 * Determinism (`AGENTS.md` §4): integer counters and the injected offer generator
 * — no wall clock, no unseeded randomness, no allocation.
 */

import type { LevelUpSelection, RunProgression } from "./run-progression";
import { LEVEL_UP_GRACE_TICKS } from "./constants";

/** `R-9.9`/`R-19.9` — the trigger an offer screen is generated for. */
export type ChoiceSource = "level" | "round";

/** The run session phase (`R-1.14`), as the FSM reads and writes it. */
export type SessionPhase =
  | "BOOTSTRAP"
  | "RUN_ACTIVE"
  | "LEVEL_UP"
  | "PAUSED"
  | "BOSS_INTRO"
  | "REGION_TRANSITION"
  | "RUN_RESULTS";

/**
 * The seams the FSM needs from its host: the session phase read/write and the
 * two rule owners it calls (offer generation and application). Injected so the
 * transitions are testable without a `Sim`.
 *
 * **Both rule hooks are REQUIRED.** An optional hook with a `?.` call
 * site cannot fail: a context that omits it compiles and the omission is a
 * silent no-op — which would stop `LU_APPLY` applying upgrades. A missing
 * member here is a compile error,
 * so a future context cannot omit it and still compile.
 *
 * {@link LevelUpSelection} (the outcome union the application hook must decide
 * between) is declared in `run-progression.ts` alongside the run state it is
 * stored on, following the `AppliedUpgradeCount` precedent — the state module
 * declares the shape, so neither side needs an upward import.
 */
export interface LevelUpContext {
  /** Read the current session phase (R-1.14). */
  getPhase(): SessionPhase;
  /** Set the session phase (R-1.14). */
  setPhase(phase: SessionPhase): void;
  /**
   * `R-9.9` — generate the offer screen for `run`'s current level and return the
   * candidate count (`05` §4.2, `04` §8.2 owns the algorithm). Called once, at
   * the end of grace.
   */
  generateOffers(run: RunProgression, source: ChoiceSource): readonly unknown[];
  /**
   * `R-19.10` — whether a round-end choice is waiting to open (`pendingRoundChoice`
   * on `world.round`, `01` R-19.3).
   */
  roundChoicePending(): boolean;
  /**
   * `R-19.10` — the round-end choice is opening now: clear the pending flag
   * (`world.round.pendingRoundChoice`, "true from a round clear until its choice
   * has opened").
   */
  consumeRoundChoice(): void;
  /**
   * `R-10.11`/`R-9.10`/`R-9.13` — REQUIRED. Decide the level-up's outcome: apply
   * the selected candidate (`sim/upgrades/apply`), apply the `R-9.10` skip
   * award, or discard (`R-9.13`). Called once per level-up: at `LU_APPLY` with
   * the delivered selection, and on the `RUN_RESULTS` discard path with
   * `{ kind: "discard" }`. The caller may declare a no-op, but it must do so
   * **by declaration** — it cannot leave the hook absent.
   */
  applySelection(run: RunProgression, selection: LevelUpSelection): void;
}

/**
 * `R-19.10` — open the round-end choice: clear the pending flag, generate its
 * offer (`source: "round"`) and enter `LU_PRESENT`. No level or XP changes, and no
 * `LevelReached` is emitted.
 */
function openRoundChoice(run: RunProgression, ctx: LevelUpContext): void {
  ctx.consumeRoundChoice();
  ctx.generateOffers(run, "round");
  run.levelUpState = "LU_PRESENT";
}

/**
 * The trigger of the choice open in `LU_PRESENT` (`05` §3.7): an XP level-up is
 * presented while `pendingLevelCount > 0` (the level being spent is still counted),
 * a round-end choice while it is `0`. The UI projection's `choice.source` reads this.
 */
export function openChoiceSource(run: RunProgression): ChoiceSource {
  return run.pendingLevelCount > 0 ? "level" : "round";
}

/**
 * Advance the level-up FSM by one tick (`R-9.8`). The caller invokes this each
 * fixed step (the registered `LevelUpSystem` does). A no-op in every state but
 * the ones with a timed transition.
 */
export function advanceLevelUpFsm(run: RunProgression, ctx: LevelUpContext): void {
  if (run.levelUpState === "LU_IDLE") {
    if (ctx.getPhase() !== "RUN_ACTIVE") return;
    if (run.pendingLevelCount > 0) {
      // R-9.8 entry: a pending level while the run is active enters LEVEL_UP.
      run.levelUpState = "LU_GRACE";
      run.graceTicksElapsed = 0;
      ctx.setPhase("LEVEL_UP");
    } else if (ctx.roundChoicePending()) {
      // R-19.10 / 05 §3.7: a round-end choice with no XP level-up ahead of it opens
      // at once, with no grace (its trigger is a timer, not a killing blow).
      openRoundChoice(run, ctx);
      ctx.setPhase("LEVEL_UP");
    }
    return;
  }

  if (run.levelUpState === "LU_GRACE") {
    run.graceTicksElapsed += 1;
    if (run.graceTicksElapsed >= LEVEL_UP_GRACE_TICKS) {
      // 05 §3.3: offers are generated at the END of grace, so the pool reflects
      // any state change (an incoming kill) that happened during grace.
      ctx.generateOffers(run, "level");
      run.levelUpState = "LU_PRESENT";
    }
    return;
  }

  if (run.levelUpState === "LU_APPLY") {
    // LU_APPLY lasts one tick: apply the selection, then exit (05 §3.3). The
    // selection is read from the run (`05` §3.2: "LU_PRESENT --candidate
    // selected--> LU_APPLY"); the source is `deliverLevelUpSelection`. A state
    // entered with no delivered selection is still a decision the caller must
    // make, so the fallback is the honest R-9.13 discard rather than a silent
    // no-op; the production path never reaches it (the system delivers, or the
    // RUN_RESULTS branch discards).
    const selection: LevelUpSelection = run.pendingLevelUpSelection ?? { kind: "discard" };
    run.pendingLevelUpSelection = null;
    ctx.applySelection(run, selection);
    run.levelUpState = "LU_EXIT";
    return;
  }

  if (run.levelUpState === "LU_EXIT") {
    // R-19.10: a round-end choice is presented with `pendingLevelCount === 0`
    // (an XP level-up is always presented with the count it is spending still in
    // it), so only a level-up consumes a queued level.
    if (run.pendingLevelCount > 0) run.pendingLevelCount -= 1;
    if (run.pendingLevelCount > 0) {
      // A queued multi-level returns to LU_PRESENT immediately; grace does not
      // re-run (05 §3.3).
      ctx.generateOffers(run, "level");
      run.levelUpState = "LU_PRESENT";
    } else if (ctx.roundChoicePending()) {
      // R-19.10 / 05 §3.7: the queue is spent and a round-end choice is waiting;
      // the session stays LEVEL_UP, so it does not return to RUN_ACTIVE between
      // the two.
      openRoundChoice(run, ctx);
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
