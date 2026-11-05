/**
 * `services/save/stats.ts` — the D4 statistics fold of `12-save.md` §2.4
 * (`12-save.md:99-115`) / `05-progression-meta.md` §11. Called by the settle at
 * `05` §8.2 step 5 (`05-progression-meta.md:569`: "§11.2 is the authoritative
 * list of which field feeds which counter"). Zero I/O, zero clock (R-16.3
 * spirit), zero mutation — a pure fold from the frozen `RunResult` onto the
 * current `StatisticsDoc`, returning a fresh object.
 *
 * **The nine names are `StatisticsDoc`'s keys and nothing else**
 * (`types.ts`, §5.1 sketch `12-save.md:459-469`, names verbatim from 05 §11.1
 * `05-progression-meta.md:745-755`; the rulebook set is R-15.1
 * `01-core-rules.md:783`). `damageDealt`/`damageTaken` and the per-tier kill
 * map are run-scoped `RunStats` (05 §11.1 `:758-767`) — discarded with the run
 * (`05` §11.3 `:798`, `12` §2.8 `:154`) — so NO durable field is fed from them
 * and they appear nowhere in this fold.
 *
 * **Maxima vs counters** per the §11.2 table (`05-progression-meta.md:774-782`,
 * cited row-per-row below): counters accumulate with `+`, maxima with
 * `Math.max` — "All durable counters are accumulated at settle (sum or max,
 * per the table above)" (05 §11.3 `:798`). Float-safe by spelling:
 * `totalPlaytimeS`/`bestSurvivalTimeS` are the two float fields
 * (`12-save.md:110-111`) and receive bare IEEE `+` / `Math.max` — no rounding,
 * no integer coercion; the seven int counters (`:105-109, :112-113`) receive
 * int + int. Only basic IEEE operations appear (R-16.6 family).
 *
 * **Never per-tick** (05 §11.4 `:802`, R-18.8 `01-core-rules.md:1115`): this
 * fold runs once per settle, from the caller's single write trigger; the
 * module itself holds no state and cannot run anywhere else.
 *
 * **Not-tallied payloads (recorded gap).** This tree's `RunResult` can carry
 * the `KILLS_NOT_TALLIED` sentinel in `totalKills`/`bossesDefeated`
 * (`src/sim/progression/run-result.ts:338`, set at `:429`/`:431`) when a caller
 * omits the tally. 05 §11.2 (`:775-776`) predates the sentinel and folds the
 * field as if always tallied; the D4 grammar is int ≥ 0 (`12-save.md:106-107`),
 * so a naive `+= -1` would drive a durable counter downward. The tree already
 * rules this shape for derived arithmetic — an absent tally contributes
 * NOTHING and the result is a lower bound (`run-result.ts:359-363`, and
 * `Math.max(0, bossesDefeated)` at `:383`) — and this fold mirrors exactly
 * that precedent: a negative contribution adds zero. This is the in-tree
 * skip-not-zero policy, not an invented default; reported to the lead as a
 * doc-vs-tree gap (05 §11.2 says nothing about sentinels).
 *
 * **The two derived counters.** `creaturesUnlocked` and `stagesCompleted` are
 * NOT accumulated independently — see the per-field notes: 05 §11.4 `:804`
 * resolves Q-5.H ("derived at settle from the durable unlock set rather than
 * tracked independently, to prevent drift"), `12` §2.3 `:97` ("derived from
 * `ownedCreatureIds.length` at settle … this resolves 05 Q-5.H"), §2.4 `:115`
 * ("recomputed from D3 on every load and every settle, never accumulated
 * independently") and the §5.4 invariant table (`12-save.md:549-550`,
 * "repairs the counter from the set, never the reverse" — the phrasing at
 * §2.5 `:125`). The `05` §11.2 rows `:777-778` state the accumulate spelling;
 * both derive/accumulate tensions are escalated with the report, not silently
 * resolved here — the derivation spelling is the one whose OUTPUT always
 * satisfies `12` §5.4, which `validateProfileDoc` already enforces on load
 * (`validate.ts:1074` for `creaturesUnlocked`, `:1096-1106` for `stagesCompleted`).
 */

import type { RunResult } from "@/sim";
import type { ProgressDoc, StatisticsDoc } from "./types";

/**
 * Count of `progress.stages` entries with `completed: true` — the definition
 * of `stagesCompleted` per `12-save.md:125` ("the count of entries with
 * `completed: true`") and the §5.4 `:550` repair direction, implemented
 * identically by `validateProfileDoc` (`validate.ts:1096-1098`). Exported so the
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
 * `KILLS_NOT_TALLIED` sentinel (`run-result.ts:338`) or worse — contributes
 * nothing, mirroring the tree's own score policy for absent tallies
 * (`run-result.ts:359-363`, `:383`). Keeps every D4 counter int ≥ 0
 * (`12-save.md:106-107`).
 */
function counterContribution(value: number): number {
  return value > 0 ? value : 0;
}

/**
 * Fold the run's `RunResult` onto the current durable statistics, field by
 * field per the 05 §11.2 table (`05-progression-meta.md:774-782`), and return
 * a FRESH `StatisticsDoc` (inputs never mutated; purity asserted in
 * `tests/save/meta/stats.test.ts`).
 *
 * `ownedCreatureIds` is the post-merge D3 list from the SAME settle
 * (`settle.ts`, `05` §8.2 step 4 `:568`); `stages` is the post-settle D5 map.
 * Both derived counters read those domains instead of accumulating — see the
 * per-field citations below.
 *
 * Per-field feeding table (RunResult field → D4 field → doc line):
 * - `totalRuns`          `+ 1` — every settle, every outcome
 *                          (05 §11.2 `:774`; `abandoned` counts as a run,
 *                          05 §6 `:369` "abandoned counts as failure for
 *                          stats, R-15.1"; R-15.1 `01-core-rules.md:783`).
 * - `totalKills`         `+= result.totalKills` (05 §11.2 `:775`; sentinel
 *                          guarded per the module header).
 * - `bossesDefeated`     `+= result.bossesDefeated` (05 §11.2 `:776`; sentinel
 *                          guarded).
 * - `stagesCompleted`    `= countCompletedStages(stages)` — derived from D5
 *                          (`12-save.md:125`, §5.4 `:550`, §2.4 `:108`); the
 *                          05 §11.2 `:777` `+= 1 iff outcome === 'victory'`
 *                          spelling coincides with this the moment a victory
 *                          completes its stage in D5 — which settle cannot yet
 *                          write (no StageId in `RunResult`; gap escalated in
 *                          `settle.ts` and the task report).
 * - `creaturesUnlocked`  `= ownedCreatureIds.length` — derived from D3
 *                          (05 §11.4 `:804`; `12-save.md:97`, `:109`, `:115`,
 *                          `:549`; resolves 05 Q-5.H). Under honest payloads
 *                          this equals the §11.2 `:778` `+= unlocksEarned.length`
 *                          row (a settled unlock adds exactly its new members,
 *                          R-15.7 one-way `01-core-rules.md:818`); the derived
 *                          form is the drift-proof resolution the docs record.
 * - `totalPlaytimeS`     `+= result.runTimeS` (05 §11.2 `:779`; float ≥ 0,
 *                          `12-save.md:110`).
 * - `bestSurvivalTimeS`  `max(current, result.survivalSeconds)` (05 §11.2
 *                          `:780`; float ≥ 0, `12-save.md:111`; R-1.13).
 * - `bestRunScore`       `max(current, result.score)` (05 §11.2 `:781`; int ≥
 *                          0, `12-save.md:112`; R-1.13 — a Classic score of 0
 *                          can never lower a stored best).
 * - `totalEssenceEarned` `+= result.essenceEarned` (05 §11.2 `:782`;
 *                          `12-save.md:115` "accumulates `RunResult.essenceEarned`
 *                          … a lifetime gross figure", int ≥ 0 `:113`).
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
    totalEssenceEarned: current.totalEssenceEarned + result.essenceEarned,
  };
}
