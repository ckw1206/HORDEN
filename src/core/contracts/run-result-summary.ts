/**
 * `core/contracts/run-result-summary` — the run-end figures the results screen
 * reads (`08` §8.3), as plain data.
 *
 * `ui` may not import `sim` (IR-5), and `RunResult` is a `sim` type (`05` §6), so
 * the results screen cannot name it. This is the view-model the screen reads
 * instead (charter §6.2: view-model types live in `core`). Every field has the
 * name and type of the same field on `RunResult`, so a `RunResult` is assignable
 * to a `RunResultSummary` with no mapping; `app/run` (L6) is the one layer that
 * imports both and holds the assignment, and the compiler checks it there.
 *
 * It is a subset on purpose: the minimal results screen needs these fields. A
 * further `RunResult` field the screen needs is added here under the same name
 * and type, never renamed or re-typed. The trigger for showing the screen is the
 * `RunEnded` event (`02` §8.2) and `UiProjection.phase === "RUN_RESULTS"`; the
 * payload is a frozen in-memory read handed over by `app/run`, not an event field
 * (`05` §1.3, `08` §8.3).
 */

import type { RunMode } from "@/core/content-enums";
import type { EventPayload } from "@/core/events";

/** `R-1.11` outcome vocabulary, taken from the `RunEnded` catalogue row (`02` §8.2). */
export type RunSummaryOutcome = EventPayload["RunEnded"]["outcome"];

/** The figures the results screen shows for one finished run (`08` §8.3, `05` §6). */
export interface RunResultSummary {
  /** `R-1.3` — the run mode. */
  readonly mode: RunMode;
  /** `R-1.11` — drives the headline; `abandoned` is labelled as such. */
  readonly outcome: RunSummaryOutcome;
  /** `R-1.15` — elapsed gameplay seconds. */
  readonly runTimeS: number;
  /** `R-9.6` — the player's level at run end. */
  readonly playerLevel: number;
  /**
   * `R-9.1` — total kills, Σ over the tiers, counted per run on the reward path.
   * `-1` (`KILLS_NOT_TALLIED`) only for a payload built without a run's tally
   * (a lab or fixture); a real run's result is always `≥ 0`.
   */
  readonly totalKills: number;
  /** `R-15.4` — Essence earned this run, including any completion bonus. */
  readonly essenceEarned: number;
}
