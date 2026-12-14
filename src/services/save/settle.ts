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
 * payload, fold D1/D3/D4/D5) live here; step 6 (the single transaction — the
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
 * | `essenceEarned`           | D1 `essenceBalance += settledEssence(…)`        | 05 §8.2 step 3; R-15.4 `01-core-rules.md`; `12-save.md` "only ever increases via settle" |
 * | `essenceEarned`           | `event.essenceAdded` (`settledEssence`)         | 05 §8.2 step 7; R-15.4 |
 * | the new D1 balance        | `event.newBalance`                     | 05; `12-save.md` |
 * | `unlocksEarned`           | D3 merge via `unlocks.ts`              | 05 §8.2 step 4; `12-save.md` sorted/unique; R-15.7 |
 * | merged D3 size            | D4 `creaturesUnlocked` (derived)       | 05 §11.4; `12-save.md` |
 * | the run itself            | D4 `totalRuns += 1`                    | 05 §11.2 |
 * | `totalKills`              | D4 `totalKills +=`                     | 05 §11.2 |
 * | `bossesDefeated`          | D4 `bossesDefeated +=`                 | 05 §11.2 |
 * | `runTimeS`                | D4 `totalPlaytimeS +=`                 | 05 §11.2 |
 * | `survivalSeconds`         | D4 `bestSurvivalTimeS = max`           | 05 §11.2 |
 * | `score`                   | D4 `bestRunScore = max`                | 05 §11.2 |
 * | `mode` + `outcome`        | D5 `progress.stages` — a Classic victory completes the MVP's stage | `12-save.md` §2.5; `R-1.11`'s victory clause (a) |
 * | the settled D5 set        | D4 `stagesCompleted` (derived)       | `12-save.md` §2.5/§5.4; 05 §11.2 |
 *
 * Fields with NO durable mapping, by the same tables: `damageDealt`/
 * `damageTaken`/`killsByTier` are run-scoped `RunStats`, discarded with the
 * run (05 §11.1, §11.3; `12-save.md`); `essenceBySource`
 * is read at step 2 (`05`) for the ledger and per `12-save.md` only
 * `lastSettledRunId` is kept of the payload; `playerLevel`/
 * `contentVersion` feed no §11.2 row (R-15.1 `01-core-rules.md` names the
 * nine persisted counters and nothing else). `mode` feeds the D5 clause only:
 * `R-1.11`'s victory clause (a) is a Classic-mode rule, so a survival-mode
 * victory completes nothing.
 *
 * **The two domains and how each is reached.**
 * - D5 `progress.stages` is written here, by the victory clause below:
 *   `R-1.11`'s victory clause (a) makes a Classic victory a stage completion,
 *   and §2.5 gives the MVP exactly one entry. The id is the shipped map
 *   record's own `id` (`MAP_DEF`, `@/content/maps/verdant_wilds`) — a content
 *   data record is where that content's values are defined, so the save layer
 *   references it rather than carrying a second copy of the string.
 *   `firstCompletedAt` stays ABSENT: §2.5 makes it optional, and this pure
 *   transform has no honest source for a timestamp — the envelope's
 *   `updatedAt` is stamped by the service after it returns
 *   (§4.1/§8.3, §6.3's purity rule), and reading a clock here is forbidden
 *   (R-16.3). The entry records the fact of completion and nothing else.
 * - D8 `characters[charId]` is not this transform's output: `applySettle` is
 *   the profile-document half of T1, and its two arguments are all it reads.
 *   The character id comes from the run configuration — whoever starts a run
 *   knows the creature it started with (`RunStarted.creatureId`,
 *   `core/events`) — and reaches the store through
 *   `SaveService.settleCharacterRank`, which takes the id as its own argument
 *   (`save-service.ts`; §8.1.1's T5 arm, §6.9's two transactions). No creature
 *   id needs to ride inside `RunResult` (05 §6, 05 Deferred Q-5.O).
 *
 * **Lane-D tick, stated plainly.** The design says a lane-D event "carries no
 * `tick`" (`05`, `02` §8.1.1 "there is no tick to correlate it
 * with", §8.2) while the `GameEvent<K>` envelope (`core/events`)
 * structurally requires a `tick: number` on every kind. The sentinel for
 * "no valid tick" is `-1` (`LANE_D_NO_TICK`, below), so the constructed value
 * carries `-1`: the PAYLOAD remains exactly `{ runId, essenceAdded, newBalance }`
 * (`core/events/index.ts`) with nothing added, and no code may order or
 * hash by that field (`02`). Retyping
 * `GameEvent` for lane D is `core/events`' owner's call, not this layer's.
 */

import type { RunLootLedger } from "@/core/contracts";
import type { GameEvent } from "@/core/events";
import { MAP_DEF } from "@/content/maps/verdant_wilds";
import type { RunResult } from "@/sim";
import { cloneInventory, creditLoot, type LootCreditReport } from "./inventory";
import { bankSeals, sealsForRun, type SealRunSetup } from "./seals";
import { creditGlyphs, creditMastery, glyphsForRun } from "./glyphs";
import { cloneSkillTrees } from "./skill-tree";
import { mergeUnlocks } from "./unlocks";
import { foldStatistics, settledEssence } from "./stats";
import type { ProfileDoc, ProgressDoc, StageId } from "./types";

/**
 * The MVP's single campaign stage (§2.5) — the shipped map record's own id,
 * read from the record so the save holds a reference to the id content owns
 * rather than a second definition of it (§1). Declared here because this
 * module is the only place that writes D5.
 */
const MVP_STAGE_ID: StageId = MAP_DEF.id;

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
  /** What the loot credit did (R-23.14), for the results screen; `null` for a duplicate or a payload with no `loot`. */
  loot: LootCreditReport | null;
}

/**
 * A run result as the settle reads it: `RunResult` plus the optional loot ledger (R-23.14) the
 * sim fills. A payload without `loot` (a lab or fixture) credits nothing.
 */
export type SettleInput = RunResult & {
  readonly loot?: RunLootLedger;
  /** R-23.37 — the setup the run played; a payload without it pays no seals. */
  readonly setup?: SealRunSetup;
};

/**
 * The D5 half of the settle: `stages` carried forward, plus the completion
 * entry when the payload is a Classic victory (`R-1.11`'s victory clause (a),
 * §2.5). An entry that already reads `completed: true` is carried with the
 * values it holds — §2.5 records the FIRST completion, so a later victory
 * writes nothing new. The input is never mutated and no entry object is shared
 * into the result (the purity rule the module header states).
 */
function stagesAfterSettlement(
  stages: ProgressDoc["stages"],
  result: RunResult,
): ProgressDoc["stages"] {
  const settled: ProgressDoc["stages"] = { ...stages };
  if (result.mode !== "classic" || result.outcome !== "victory") return settled;
  const prior = settled[MVP_STAGE_ID];
  settled[MVP_STAGE_ID] = prior?.completed === true ? { ...prior } : { completed: true };
  return settled;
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
 * First settle: D1 balance += `settledEssence(essenceEarned)` (05 §8.2, R-15.4), the run's loot ledger credited
 * to D1 gold and D9 (R-23.14, R-23.8, R-23.17; `inventory.ts`), D3 =
 * `mergeUnlocks` of `unlocksEarned` (sorted/unique/starter in
 * `unlocks.ts`), D5 = `stagesAfterSettlement` (the Classic-victory completion,
 * §2.5/§2.8), D4 = `foldStatistics` reading the post-settle D3 and
 * D5 (§11.2; derivations cited in `stats.ts`), `lastSettledRunId` = `runSeed`
 * (writing it in the SAME transaction as the fields it settles is the
 * service's step 6), and the `RunResultCommitted` value is built from the
 * settled numbers (`core/events`). The unwritten domain (`achievements` — reserved empty,
 * §2.7) is carried as a fresh shallow copy, as is `progress` for every
 * payload that is not a Classic victory, so no mutable object is ever aliased
 * between input and output; the input is never mutated (purity asserted by
 * `tests/save/meta/settle.test.ts`).
 */
export function applySettle(profile: ProfileDoc, result: SettleInput): SettleOutcome {
  // §11.1 — guarded BEFORE it mutates; the id alone keys the no-op.
  if (result.runSeed === profile.lastSettledRunId) {
    return { doc: profile, event: null, loot: null };
  }

  // Step 3 (05): D1 essence delta. R-15.4 (01) — the balance receives the
  // whole Essence of the earned total, `settledEssence(essenceEarned)`: the in-run total
  // may be fractional (R-9.6) and the balance is an integer (12-save.md §2.1).
  // A failure run banks what it banked (R-15.10, 01).
  const essenceAdded = settledEssence(result.essenceEarned);
  const newBalance = profile.currency.essenceBalance + essenceAdded;

  // Step 4 (05): D3 merge (dedupe + sort + starter, 12-save.md).
  const ownedCreatureIds = mergeUnlocks(profile.unlocks.ownedCreatureIds, result.unlocksEarned);

  // Step 4b (12-save.md §2.5/§2.8): the D5 set the settle hands on. Built
  // BEFORE the fold so `stagesCompleted` derives from the settled set — §5.4
  // repairs the counter FROM the set, never the reverse.
  const stages = stagesAfterSettlement(profile.progress.stages, result);

  // Step 5 (05 → §11.2): the nine-counter fold; the two derived counters
  // read the post-settle D3/D5 (citations in stats.ts).
  const statistics = foldStatistics(profile.statistics, result, ownedCreatureIds, stages);

  const folded: ProfileDoc = {
    currency: { ...profile.currency, essenceBalance: newBalance },
    unlocks: { ownedCreatureIds },
    statistics,
    progress: { stages },
    achievements: { ...profile.achievements },
    inventory: cloneInventory(profile.inventory),
    skillTrees: cloneSkillTrees(profile.skillTrees),
    lastSettledRunId: result.runSeed,
  };

  // R-23.14: the run's loot rides the same transaction and the same account lane as Essence, on
  // every outcome (the fold above does not branch on `outcome`).
  const credit = result.loot === undefined ? null : creditLoot(folded, result.loot);
  const doc = credit === null ? folded : credit.doc;
  // R-23.37: seals bank in the same transaction; `doc.inventory` is this settle's own copy.
  const seals = result.setup === undefined ? null : sealsForRun(result, result.setup);
  if (seals !== null) bankSeals(doc.inventory, seals);
  // R-23.41: glyphs credit the same way, from the same setup.
  const glyphs =
    result.setup === undefined
      ? null
      : creditGlyphs(doc.inventory, glyphsForRun(result, result.setup));
  // R-23.43: the equipped weapon's mastery, from the same setup.
  const mastery =
    result.setup === undefined ? null : creditMastery(doc.inventory, result, result.setup);

  // Step 7's VALUE (05), emitted by the service only after the commit.
  // runId == runSeed (05). tick: the no-tick sentinel — header.
  const event: GameEvent<"RunResultCommitted"> = {
    kind: "RunResultCommitted",
    tick: LANE_D_NO_TICK,
    runId: result.runSeed,
    essenceAdded,
    newBalance,
  };

  const loot =
    credit === null
      ? null
      : {
          ...credit.report,
          ...(seals === null ? {} : { seals }),
          ...(glyphs === null ? {} : { glyphs }),
          ...(mastery === null ? {} : { mastery }),
        };
  return { doc, event, loot };
}
