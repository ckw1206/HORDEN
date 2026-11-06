/**
 * `services/save/settle.ts` — the pure document half of the settle
 * (`12-save.md` §8.1 T1, `05-progression-meta.md` §8.2 steps 2–5)
 * plus the anti-double-commit guard (§11.1). `(ProfileDoc,
 * RunResult) → { doc, event }`. Zero I/O, zero clock (R-16.3 spirit — no
 * `Date.now` anywhere; envelope stamping is the service layer's,
 * `12-save.md` §4.1/§8.3).
 *
 * **The boundary (the save service's half, deliberately absent here).** This module is
 * the doc transform only. The seven-step commit splits: steps 2–5 (read the
 * payload, fold D1/D3/D4) live here; step 6 (the single transaction — the
 * same-transaction write of `lastSettledRunId` with the balance/unlocks/stats
 * it settles, `12-save.md`, §11.2) and step 7 (emission AFTER
 * commit, outside the tick buffer, `05`/, `12` §3.5 step 7) are the
 * SaveService's. The event VALUE is constructed here so the emitted
 * payload is exactly the settled numbers; the emission itself is not.
 *
 * **Anti-double-commit (`12-save.md` §11.1, rule R-15.4).** The run id is
 * `runSeed` — "It is the settle key"; `runId == runSeed`
 * (`05-progression-meta.md`). A payload whose `runSeed` equals the stored
 * `lastSettledRunId` is a NO-OP that returns the input document untouched and
 * **emits nothing**: "the `alreadySettled` path … returns before the emission,
 * so a re-delivered `RunEnded` can never produce a second `RunResultCommitted`".
 * The guard is keyed on the id ALONE — nothing in §11.1 makes a
 * zero-essence or otherwise-delta-free payload a no-op; a fresh run with
 * `essenceEarned: 0` still commits (`totalRuns` folds every outcome, 05 §11.2)
 * and still emits, with `essenceAdded: 0`. Both directions asserted in
 * `tests/save/meta/settle.test.ts`.
 *
 * **The RunResult → D-field mapping table** (each fold cites its line; the
 * authoritative list is 05 §8.2 step 5 → §11.2):
 *
 * | RunResult field           | feeds                                  | citation |
 * |---------------------------|----------------------------------------|----------|
 * | `runSeed`                 | `profile.lastSettledRunId` (commit)    | `12-save.md`; 05 |
 * | `runSeed`                 | the duplicate guard                    | `12-save.md` |
 * | `runSeed`                 | `event.runId` (`runId == runSeed`)     | 05; `02` §8.2; `core/events/index.ts` |
 * | `essenceEarned`           | D1 `essenceBalance +=`                 | 05 §8.2 step 3; R-15.4 `01-core-rules.md`; `12-save.md` "only ever increases via settle" |
 * | `essenceEarned`           | `event.essenceAdded`                   | 05 §8.2 step 7 |
 * | the new D1 balance        | `event.newBalance`                     | 05; `12-save.md` |
 * | `unlocksEarned`           | D3 merge via `unlocks.ts`              | 05 §8.2 step 4; `12-save.md` sorted/unique; R-15.7 |
 * | merged D3 size            | D4 `creaturesUnlocked` (derived)       | 05 §11.4; `12-save.md` |
 * | the run itself            | D4 `totalRuns += 1`                    | 05 §11.2 |
 * | `totalKills`              | D4 `totalKills +=`                     | 05 §11.2 |
 * | `bossesDefeated`          | D4 `bossesDefeated +=`                 | 05 §11.2 |
 * | `runTimeS`                | D4 `totalPlaytimeS +=`                 | 05 §11.2 |
 * | `survivalSeconds`         | D4 `bestSurvivalTimeS = max`           | 05 §11.2 |
 * | `score`                   | D4 `bestRunScore = max`                | 05 §11.2 |
 * | `outcome`                 | (stagesCompleted — via D5 derivation)  | see the D5 gap below; 05 §11.2 |
 *
 * Fields with NO durable mapping, by the same tables: `damageDealt`/
 * `damageTaken`/`killsByTier` are run-scoped `RunStats`, discarded with the
 * run (05 §11.1, §11.3; `12-save.md`); `essenceBySource`
 * is read at step 2 (`05`) for the ledger and per `12-save.md` only
 * `lastSettledRunId` is kept of the payload; `mode`/`playerLevel`/
 * `contentVersion` feed no §11.2 row (R-15.1 `01-core-rules.md` names the
 * nine persisted counters and nothing else).
 *
 * **Two recorded gaps (escalated, NOT invented around).**
 * - D5 `progress.stages`: `12-save.md` wants the single MVP stage set
 *   `completed: true` on the first Classic victory, and §2.8 counts D5
 *   among what "the settle transaction" folds — but no `RunResult` field names
 *   a stage (05 §6; `run-result.ts` carries none), the §2.5
 *   example id `classic_verdant_wilds` matches nothing shipped (the
 *   one MapDef id is `map_verdant_wilds`, `src/content/maps/verdant_wilds/
 *   map.ts`), and no `StageId` declaration site exists. Under the
 *   non-invention rule, D5 is carried untouched and `stagesCompleted` is
 *   derived from it (`stats.ts`; `12-save.md` repairs the counter from the
 *   set, "never the reverse"). The 05 §11.2 `+= 1 iff victory` row
 *   therefore collides with the §5.4 load invariant until the owner names the
 *   stage id (or adds one to `RunResult`) — an open question for the owner.
 * - D8 `characters[charId]`: the settle cannot name WHICH creature ran —
 *   `RunResult` carries no creature id (05 §6; 05 Deferred Q-5.O:
 *   "the settle path cannot yet name which creature a run used, and D8's key
 *   needs it"; 05 Deferred Q-5.O). No `CharacterDoc` transform exists in these
 *   four modules and none is attempted; consistent with `12-save.md` —
 *   "in the MVP's normal flow, T5 fires zero times" — and the D8 half of T1
 *   stays blocked on the missing creature id. The save service must not synthesize a key here.
 *
 * **Lane-D tick, stated plainly.** The design says a lane-D event "carries no
 * `tick`" (`05`, `02` §8.1.1 "there is no tick to correlate it
 * with", §8.2) while the `GameEvent<K>` envelope (`core/events`)
 * structurally requires a `tick: number` on every kind. The tree's own
 * sentinel for "no valid tick" is `-1` (`sim/snapshot/publish-render-snapshot`,
 * `render/game/renderer`), so the constructed value carries
 * `-1`: the PAYLOAD remains exactly `{ runId, essenceAdded, newBalance }`
 * (`core/events/index.ts`) with nothing added, and no code may order or
 * hash by that field (`02`). Retyping
 * `GameEvent` for lane D is `core/events`' owner's call, not this layer's.
 */

import type { GameEvent } from "@/core/events";
import type { RunResult } from "@/sim";
import { mergeUnlocks } from "./unlocks";
import { foldStatistics } from "./stats";
import type { ProfileDoc } from "./types";

/**
 * The "no valid tick" sentinel for the structurally-required envelope field —
 * see the module header (lane D carries no tick; `-1` is the tree's existing
 * spelling of that fact).
 */
export const LANE_D_NO_TICK = -1;

/** The settle transform's result: the next ProfileDoc, and the lane-D commit
 * event value for a real commit — or the input doc and `null` for a duplicate
 * (`12-save.md`, "a no-op settle emits nothing"). */
export interface SettleOutcome {
  doc: ProfileDoc;
  event: GameEvent<"RunResultCommitted"> | null;
}

/**
 * Apply the settle of a frozen `RunResult` to a `ProfileDoc`, purely.
 *
 * Duplicate (`result.runSeed === profile.lastSettledRunId` — §11.1):
 * the input document reference comes back untouched — nothing is copied,
 * nothing is built — and `event` is `null` ("returns before the emission",
 * `12-save.md`). A `lastSettledRunId` of 0 means "no run settled yet"
 * (`12-save.md`), and run seeds are non-zero by §11.1, so a fresh
 * profile can never false-positive the guard for a legal payload.
 *
 * First settle: D1 balance += `essenceEarned` (05 §8.2, R-15.4), D3 =
 * `mergeUnlocks` of `unlocksEarned` (sorted/unique/starter in
 * `unlocks.ts`), D4 = `foldStatistics` reading the post-merge D3 and the
 * as-is D5 (§11.2; derivations cited in `stats.ts`),
 * `lastSettledRunId` = `runSeed` (writing it in the SAME
 * transaction as the fields it settles is the service's step 6), and the
 * `RunResultCommitted` value is built from the settled numbers
 * (`core/events`). Unwritten domains (`metaUpgrades` — D2 moves
 * only via purchase, `12-save.md`; `progress` — the D5 gap in the module
 * header; `achievements` — reserved empty, §2.7) are carried as fresh
 * shallow copies so no mutable object is ever aliased between input and
 * output; the input is never mutated (purity asserted by
 * `tests/save/meta/settle.test.ts`).
 */
export function applySettle(profile: ProfileDoc, result: RunResult): SettleOutcome {
  // §11.1 — guarded BEFORE it mutates; the id alone keys the no-op.
  if (result.runSeed === profile.lastSettledRunId) {
    return { doc: profile, event: null };
  }

  // Step 3 (05): D1 essence delta. R-15.4 (01) — the whole earned
  // total lands; a failure run banks what it banked (R-15.10, 01).
  const essenceAdded = result.essenceEarned;
  const newBalance = profile.currency.essenceBalance + essenceAdded;

  // Step 4 (05): D3 merge (dedupe + sort + starter, 12-save.md).
  const ownedCreatureIds = mergeUnlocks(profile.unlocks.ownedCreatureIds, result.unlocksEarned);

  // Step 5 (05 → §11.2): the nine-counter fold; the two derived counters
  // read the post-settle D3/D5 (citations in stats.ts).
  const statistics = foldStatistics(
    profile.statistics,
    result,
    ownedCreatureIds,
    profile.progress.stages,
  );

  const doc: ProfileDoc = {
    currency: { essenceBalance: newBalance },
    metaUpgrades: { levels: { ...profile.metaUpgrades.levels } },
    unlocks: { ownedCreatureIds },
    statistics,
    // D5 untouched — StageId gap; see the module header (escalated).
    progress: { stages: { ...profile.progress.stages } },
    achievements: { ...profile.achievements },
    lastSettledRunId: result.runSeed,
  };

  // Step 7's VALUE (05), emitted by the service only after the commit.
  // runId == runSeed (05). tick: the no-tick sentinel — header.
  const event: GameEvent<"RunResultCommitted"> = {
    kind: "RunResultCommitted",
    tick: LANE_D_NO_TICK,
    runId: result.runSeed,
    essenceAdded,
    newBalance,
  };

  return { doc, event };
}
