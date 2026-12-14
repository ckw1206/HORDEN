/**
 * `app/run/run-settlement` — what a finished run writes, and the seam it writes through
 * (`12` §8.1, §8.1.2). L6.
 *
 * Every shipped session is a guest session (`08` §2.5.2), so a run that ends writes one thing
 * unprompted: the creature's personal rank (`settleCharacterRank`, the T5-alone case). The
 * account half (Essence, unlocks, statistics) is written only when the player answers
 * the results step finishes, through `settleRun` (T6), with no prompt. Neither call is
 * reachable from the tick or the render loop (R-18.8): the lifecycle makes each from the
 * results step, once per run.
 */

import type { RunHistoryEntry, RunResultSummary } from "@/core/contracts";
import type {
  CharacterDoc,
  CharacterRankWrite,
  LoadResult,
  SealRunSetup,
  SettleResult,
} from "@/services/save";
import type { RunResult } from "@/sim";

/** The part of `SaveService` the run's save flow calls (a structural subset, so a test can fake it). */
export interface RunSaveSeam {
  getCharacter(id: string): Promise<LoadResult<CharacterDoc>>;
  settleCharacterRank(id: string, doc: CharacterDoc): Promise<CharacterRankWrite>;
  /** R-23.37 — `setup` is the difficulty and challenge the run played, for its seals. */
  settleRun(result: RunResult & { readonly setup?: SealRunSetup }): Promise<SettleResult>;
  /** `12` §17 — record one finished run in the play history; resolves `false` when it was not stored. */
  appendRunHistory(entry: RunHistoryEntry): Promise<boolean>;
}

/** Shown when the rank write fails or is rejected (`12` §9.4: a loss is never silent). */
export const NOTICE_RANK_NOT_SAVED = "This run's rank could not be saved on this device.";

/** Shown when the run's automatic save could not commit. */
export const NOTICE_KEEP_FAILED = "Your progress from this run could not be saved.";

/**
 * The personal-rank fold of one finished run into the creature's record (`12` §2.9.3): the
 * two personal bests only ever rise. `runsCompleted` and `tier` are carried, because no rule
 * names when either moves (`12` §8.1.1).
 */
export function foldCharacterRank(
  previous: CharacterDoc,
  result: Pick<RunResultSummary, "score" | "survivalSeconds">,
): CharacterDoc {
  return {
    bestRunScore: Math.max(previous.bestRunScore, result.score),
    bestSurvivalTimeS: Math.max(previous.bestSurvivalTimeS, result.survivalSeconds),
    runsCompleted: previous.runsCompleted,
    tier: previous.tier,
  };
}
