/**
 * `services/save/stats.ts` — the D4 statistics fold of `12-save.md` §2.4
 * (`12-save.md`) / `05-progression-meta.md` §11. Called by the settle at
 * `05` §8.2 step 5 (`05-progression-meta.md`: "§11.2 is the authoritative
 * list of which field feeds which counter"). Zero I/O, zero clock (R-16.3
 * spirit), zero mutation — a pure fold from the frozen `RunResult` onto the
 * current `StatisticsDoc`, returning a fresh object.
 *
 * **The nine names are `StatisticsDoc`'s keys and nothing else**
 * (`types.ts`, §5.1 sketch `12-save.md`, names verbatim from 05 §11.1
 * `05-progression-meta.md`; the rulebook set is R-15.1
 * `01-core-rules.md`). `damageDealt`/`damageTaken` and the per-tier kill
 * map are run-scoped `RunStats` (05 §11.1) — discarded with the run
 * (`05` §11.3, `12` §2.8) — so NO durable field is fed from them
 * and they appear nowhere in this fold.
 *
 * **Maxima vs counters** per the §11.2 table (`05-progression-meta.md`,
 * cited row-per-row below): counters accumulate with `+`, maxima with
 * `Math.max` — "All durable counters are accumulated at settle (sum or max,
 * per the table above)" (05 §11.3). Float-safe by spelling:
 * `totalPlaytimeS`/`bestSurvivalTimeS` are the two float fields
 * (`12-save.md`) and receive bare IEEE `+` / `Math.max` — no rounding,
 * no integer coercion; the seven int counters receive
 * int + int. Only basic IEEE operations appear (R-16.6 family).
 *
 * **Never per-tick** (05 §11.4, R-18.8 `01-core-rules.md`): this
 * fold runs once per settle, from the caller's single write trigger; the
 * module itself holds no state and cannot run anywhere else.
 *
 * **Not-tallied payloads (05 §11.2).** This tree's `RunResult` can carry the
 * `KILLS_NOT_TALLIED` sentinel in `totalKills`/`bossesDefeated`
 * (`src/sim/progression/run-result.ts`) when a caller omits the tally.
 * 05 §11.2's rule: the sentinel contributes NOTHING — the settle fold skips
 * that field and the durable counter keeps its value — exactly as the score
 * fold treats an absent tally (`run-result.ts`'s not-tallied precedent, and
 * its `Math.max(0, bossesDefeated)` clamp). The D4 grammar keeps every
 * counter int ≥ 0 (`12-save.md`), so `counterContribution` is the skip in
 * code: a negative contribution adds zero.
 *
 * **The two derived counters.** `creaturesUnlocked` and `stagesCompleted` are
 * NOT accumulated independently — see the per-field notes: 05 §11.4
 * resolves Q-5.H ("derived at settle from the durable unlock set rather than
 * tracked independently, to prevent drift"), `12` §2.3 ("derived from
 * `ownedCreatureIds.length` at settle … this resolves 05 Q-5.H"), §2.4
 * ("recomputed from D3 on every load and every settle, never accumulated
 * independently") and the §5.4 invariant table (`12-save.md`,
 * "repairs the counter from the set, never the reverse" — the phrasing at
 * §2.5). The `05` §11.2 rows spell the same outcome as an accumulation; the
 * derivation is the form this fold keeps, because it is the one whose OUTPUT
 * always satisfies `12` §5.4 — the invariant `validateProfileDoc` enforces on
 * load for both counters, in that same from-the-set direction
 * (`validate.ts`).
 */

import type { RunResult } from "@/sim";
import type { ProgressDoc, StatisticsDoc } from "./types";

/**
 * Count of `progress.stages` entries with `completed: true` — the definition
 * of `stagesCompleted` per `12-save.md` ("the count of entries with
 * `completed: true`") and the §5.4 repair direction, implemented
 * identically by `validateProfileDoc` (`validate.ts`). Exported so the
 * settle derives the counter from the SAME reading the load repair uses.
 */
export function countCompletedStages(stages: ProgressDoc["stages"]): number {
  let completed = 0;
  for (const entry of Object.values(stages)) {
    if (entry.completed === true) completed += 1;
  }
  return completed;
}

/**
 * A durable counter contribution from the payload: a tallied value (≥ 0)
 * contributes itself; a negative value — which for these fields is the
 * `KILLS_NOT_TALLIED` sentinel (`run-result.ts`) or worse — contributes
 * nothing, mirroring the tree's own score policy for absent tallies
 * (`run-result.ts`). Keeps every D4 counter int ≥ 0
 * (`12-save.md`).
 */
function counterContribution(value: number): number {
  return value > 0 ? value : 0;
}

/**
 * Float drift a settle absorbs before flooring (R-15.4, `DECISIONS.md` D-586).
 * A true fractional part is a multiple of 0.0025 (R-9.1, R-9.6, R-1.21), far above this, so it never rounds one up.
 */
export const SETTLE_EPSILON = 1e-6;

/**
 * The whole Essence a settle adds for an earned total:
 * `floor(essenceEarned + SETTLE_EPSILON)` (R-15.4, `DECISIONS.md` D-586). The
 * in-run total may be fractional (R-9.6); a true fraction is dropped, and a sum
 * that drifted just under a whole number (ten awards of 0.1) settles as that
 * whole number. The balance, `totalEssenceEarned`, the HUD's Essence readout and
 * the results screen's Essence total all read this value.
 */
export function settledEssence(essenceEarned: number): number {
  return Math.floor(essenceEarned + SETTLE_EPSILON);
}

/**
 * Fold the run's `RunResult` onto the current durable statistics, field by
 * field per the 05 §11.2 table (`05-progression-meta.md`), and return
 * a FRESH `StatisticsDoc` (inputs never mutated; purity asserted in
 * `tests/save/meta/stats.test.ts`).
 *
 * `ownedCreatureIds` is the post-merge D3 list from the SAME settle
 * (`settle.ts`, `05` §8.2 step 4); `stages` is the post-settle D5 map.
 * Both derived counters read those domains instead of accumulating — see the
 * per-field citations below.
 *
 * Per-field feeding table (RunResult field → D4 field → doc line):
 * - `totalRuns`          `+ 1` — every settle, every outcome
 *                          (05 §11.2; `abandoned` counts as a run,
 *                          05 §6 "abandoned counts as failure for
 *                          stats, R-15.1"; R-15.1 `01-core-rules.md`).
 * - `totalKills`         `+= result.totalKills` (05 §11.2; sentinel
 *                          guarded per the module header).
 * - `bossesDefeated`     `+= result.bossesDefeated` (05 §11.2; sentinel
 *                          guarded).
 * - `stagesCompleted`    `= countCompletedStages(stages)` — derived from D5
 *                          (`12-save.md`, §5.4, §2.4); the
 *                          05 §11.2 `+= 1 iff outcome === 'victory'`
 *                          spelling coincides with it because the settle
 *                          writes its D5 entry from the same payload before
 *                          this fold runs (`settle.ts`, `stagesAfterSettlement`;
 *                          `R-1.11`'s victory clause (a)).
 * - `creaturesUnlocked` `= ownedCreatureIds.length` — derived from D3
 *                          (05 §11.4; `12-save.md`,
 * resolves 05 Q-5.H). Under honest payloads
 *                          this equals the §11.2 `+= unlocksEarned.length`
 *                          row (a settled unlock adds exactly its new members,
 *                          R-15.7 one-way `01-core-rules.md`); the derived
 *                          form is the drift-proof resolution the docs record.
 * - `totalPlaytimeS`     `+= result.runTimeS` (05 §11.2; float ≥ 0,
 *                          `12-save.md`).
 * - `bestSurvivalTimeS` `max(current, result.survivalSeconds)` (05 §11.2
 * float ≥ 0, `12-save.md`; R-1.13).
 * - `bestRunScore`       `max(current, result.score)` (05 §11.2; int ≥
 *                          0, `12-save.md`; R-1.13 — a Classic score of 0
 *                          can never lower a stored best).
 * - `totalEssenceEarned` `+= settledEssence(result.essenceEarned)` (05 §11.2;
 *                          `12-save.md` "accumulates `RunResult.essenceEarned`
 *                          … a lifetime gross figure", int ≥ 0; the
 *                          floored value the balance receives, R-15.4).
 */
export function foldStatistics(
  current: StatisticsDoc,
  result: RunResult,
  ownedCreatureIds: readonly string[],
  stages: ProgressDoc["stages"],
): StatisticsDoc {
  return {
    totalRuns: current.totalRuns + 1,
    totalKills: current.totalKills + counterContribution(result.totalKills),
    bossesDefeated: current.bossesDefeated + counterContribution(result.bossesDefeated),
    stagesCompleted: countCompletedStages(stages),
    creaturesUnlocked: ownedCreatureIds.length,
    totalPlaytimeS: current.totalPlaytimeS + result.runTimeS,
    bestSurvivalTimeS: Math.max(current.bestSurvivalTimeS, result.survivalSeconds),
    bestRunScore: Math.max(current.bestRunScore, result.score),
    totalEssenceEarned: current.totalEssenceEarned + settledEssence(result.essenceEarned),
  };
}
