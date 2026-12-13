/**
 * `core/contracts/run-ui-bridge` — the commands the UI sends down to the run
 * (`08` §3.4).
 *
 * `ui` may not import `sim` (IR-5) and `app` sits above `ui`, so the interface the
 * UI holds is declared here, below both. `app/run` (L6) implements it and injects
 * it into the UI store; the UI calls it and reads nothing back through it. Reads
 * come only from the throttled `UiProjection` (`02` §9.2). Commands down, events
 * and snapshots up (IR-12).
 *
 * Every method is a request. The sim applies a level-up selection at its next
 * tick (`05` §3.2) and stays frozen until one arrives (`05` §3.4, `R-14.3`), so a
 * call never returns a result: the UI observes the outcome in the next projection.
 */

import type { UpgradeDefId } from "@/core/ids";
import type { DefenseUiCommand } from "./defense-ui";

/** The UI → run command surface (`08` §3.4). */
export interface RunUiBridge {
  /** → session `PAUSED` (`R-14.9`). */
  pause(): void;
  /** → session `RUN_ACTIVE`; the accumulator restarts at 0 (`R-14.9`, `R-18.9`). */
  resume(): void;
  /** → `RUN_RESULTS` with outcome `abandoned` (`R-1.11`'s abandonment clause). */
  abandonRun(): void;
  /** Tear down the run and build a fresh one with a new run seed (`R-1.2`, `08` §8.5). */
  restartRun(): void;
  /**
   * Pick one of the offered level-up candidates (`R-9.9`). `replaceSlot` is the active slot a
   * new ability replaces while every active slot is full, `1..SLOTS_ACTIVE_MAX-1` (`R-10.9`); the
   * run refuses an apply whose target is missing or illegal and the offer stays open.
   */
  selectUpgrade(upgradeDefId: UpgradeDefId, replaceSlot?: number): void;
  /** Decline the offer (`R-9.10`). */
  skipLevelUp(): void;
  /** Redraw the offer (`R-9.10`, `R-18.20`). */
  reroll(): void;
  /** Remove one candidate from the pool for the rest of the run (`R-9.10`). */
  banish(upgradeDefId: UpgradeDefId): void;
  /**
   * Leave the results or pause screen for the main menu (`08` §2.2, §8.5). The run is
   * disposed; whether its Essence was kept is `keepProgress`'s, never this call's.
   */
  quitToMenu(): void;
  /**
   * Commit the finished run's Essence to the durable profile (`08` §8.4, `12` §8.1.2): one
   * settlement of the current run only, refused for an older run or a second call.
   */
  keepProgress(): void;
  /** D-682: an altar command of the goddess defense run (buy, kindling, skip prep, vow, kindle). */
  defense?(command: DefenseUiCommand): void;
}
