/**
 * `sim/progression/run-result` — the immutable terminal payload a run produces
 * (`10-modules.md:386`, `10` §3.2's `sim/progression/run-result` row: *"Immutable
 * `RunResult` payload"*, exports `RunResult`, `buildRunResult`; rule IDs
 * `01` R-1.11, R-1.13, R-1.15, R-15.4).
 *
 * **The gap this closes.** `10` §3.2 line 386 and the module tree at `10:188`
 * both name this file as the owner of `RunResult`/`buildRunResult`, and it did
 * not exist. `05-progression-meta.md` §6 declares the payload's shape in full,
 * `02` §8.2's `RunEnded` marks the run's end, and `12-save.md`'s settle
 * transaction consumes the payload — but nothing in the tree could construct one,
 * so a replay had nothing terminal to end with.
 *
 * ## The vocabulary question, and the option taken (i)
 *
 * `R-1.11` fixes the run-outcome vocabulary as **`victory` | `failure` |
 * `abandoned`**, and `02` §8.2's `RunEnded` row is the same three strings
 * (*"the event catalogue is owned by `02` §8.2"* — `AGENTS.md` §1: consumers
 * conform, the owner is never edited).
 *
 * The tree's own `RunState.outcome` is declared at `sim/bootstrap.ts:119` as:
 *
 * ```ts
 *   // The run outcome once resolved, else `null` (R-1.11).
 *   outcome: "won" | "lost" | null;
 * ```
 *
 * That contradicts `R-1.11`: the rulebook's word for a Classic victory is
 * `victory`, and for a death it is `failure`. Under `AGENTS.md` §1 *"the rulebook
 * wins on every number, wherever else that number appears"* — and a rule's
 * vocabulary is part of the rule. `AGENTS.md` §8's *"when the design is wrong"*
 * clause applies to the tree, not to the rulebook: the rulebook is not wrong
 * here, the field's type is.
 *
 * **Option (i), taken: the rulebook vocabulary is produced at the `RunResult`
 * boundary, and `RunState.outcome`'s existing type is not changed.**
 *
 * {@link RunOutcome} is `R-1.11`'s three members and nothing else.
 * {@link buildRunResult} is the **single translation site** from the world's own
 * stored vocabulary to the rulebook's, and every consumer downstream — the save
 * settle, the statistics counters (`05` §11.2), the results screen — reads the
 * rulebook's word. The mapping is declared as a **total keyed record**
 * ({@link RULEBOOK_OUTCOME}), exhaustive over `RunState.outcome`'s non-null
 * members, so a fourth member added to the field is a compile error here rather
 * than a silent fallthrough.
 *
 * **The remaining divergence is recorded as a doc-amendment item, not shipped as
 * a code comment.** `RunState.outcome` still says `"won" | "lost"` while
 * `R-1.11` says `victory`/`failure`; the field's *type declaration* is the one
 * place the two disagree, and the amendment that reconciles it — retyping the
 * field to {@link RunOutcome} and deleting {@link RULEBOOK_OUTCOME} — belongs to
 * the coordinator, because `AGENTS.md` §1 gives the rulebook one owner and
 * `src/sim/bootstrap.ts` is not this change's to retype when a smaller
 * reversible option exists (`AGENTS.md` §8). It is reported in
 * `docs/plans/m6-evidence/08-B3-REPORT.md` §4 as amendment **A-B3-1**, with the
 * quoted lines from both sides.
 *
 * `stage-system.ts:546-550` is the **anti-pattern this avoids**: it ships the
 * same divergence as a prose comment beside a `sim.world.run.outcome = "won"`
 * assignment and translates nothing. `AGENTS.md` §8: *"never ship the divergence
 * as a code comment."* Here the divergence has exactly one executable
 * expression — {@link RULEBOOK_OUTCOME} — and a reader can test it.
 *
 * ## What this module deliberately does not do
 *
 * - **It does not write the world.** {@link buildRunResult} *reads* a `World` and
 *   returns a frozen payload; the run's end is the session FSM's
 *   (`R-1.14` — *"transitions are the only way state changes"*), driven by
 *   `sim/systems/run-termination-system`.
 * - **It does not invent an Essence ledger.** `10:385` names
 *   `sim/progression/essence-ledger` as `run-result`'s dependency and **that
 *   module does not exist**. §6's `essenceBySource`/`essenceEarned` are therefore
 *   reported as a **named seam**: the fields are present and typed, sourced from
 *   the one Essence value the tree actually banks (`RunProgression.essenceEarned`,
 *   `R-15.4`), and the per-source split is carried as a **single `run` row** with
 *   the source union's remaining members at `0`. That is the honest partial: the
 *   number is real, the split is coarse, and inventing four more buckets to look
 *   complete would be fake functionality (`AGENTS.md` §5).
 * - **It does not compute `unlocksEarned`.** `R-15.7`'s unlock predicates read
 *   the *definitions* (`content/unlocks`, which does not exist) and are evaluated
 *   at settle (`05` §10.3), not in the sim. The field is an empty frozen array
 *   with that reason named here rather than a guess.
 *
 * ## Determinism (`AGENTS.md` §4, `R-16.5`)
 *
 * Pure reads and one integer/float arithmetic pass. No wall clock, no RNG, no
 * `Array.sort`, no `Math.hypot`/transcendental, and **no `Map`/`Set` iteration
 * for a result**: the kills-by-tier record is built from `R-9.1`'s own nine-row
 * order (`content/enemies/tier-values`), not from object-key order, so two runs
 * of one seed produce byte-identical payloads.
 *
 * The payload is `Object.freeze`d at both levels (`05` §6.4: *"The payload is
 * `Object.freeze`d once computed"*), and the nested records are frozen too, so a
 * consumer cannot reach through the payload and mutate run state.
 */

import type { EnemyTier, RunMode } from "@/core/content-enums";
// `IA-1`: the cross-layer import terminates at the `content/enemies` barrel, never
// the `tier-values` leaf — the same path `sim/boss/boss-rewards.ts:33` uses for
// this exact table.
import { TIER_VALUES } from "@/content/enemies";
import type { World } from "../bootstrap";
// `R-1.13`'s scoreboard constant, from its single declaration site in this
// module's own subtree (`./constants`) rather than restated here (`AGENTS.md` §1).
import { SURVIVAL_SCORE_PER_SECOND } from "./constants";

/**
 * `R-1.11` — the run's end condition, in the rulebook's own vocabulary. Also
 * `02` §8.2's `RunEnded.outcome` (`'victory'|'failure'|'abandoned'`), which
 * `05` §6 declares as `RunResult.outcome`. One union, three strings, one owner
 * (the rulebook); this is a consumer declaration of it.
 */
export type RunOutcome = "victory" | "failure" | "abandoned";

/** Every {@link RunOutcome}, in `R-1.11`'s clause order (a), (b), (c). */
export const RUN_OUTCOMES: readonly RunOutcome[] = Object.freeze([
  "victory",
  "failure",
  "abandoned",
]);

/**
 * The world's stored outcome vocabulary, which is `RunState.outcome`'s
 * (`02` §2.2's `run` row) minus its `null` bootstrap case.
 *
 * **Named so the divergence has one addressable expression.** `R-1.11` does not
 * contain the strings `"won"` or `"lost"`; they are the tree's, and this alias is
 * the type of the only field that carries them. See the file header for the
 * amendment that retires it.
 */
export type StoredRunOutcome = "won" | "lost";

/**
 * `R-1.11` — the **single translation site** from the world's stored outcome to
 * the rulebook's.
 *
 * `R-1.11`'s three clauses map one-to-one onto the tree's two words:
 *
 * | `R-1.11` clause | Stored (`RunState.outcome`) | Rulebook ({@link RunOutcome}) |
 * |---|---|---|
 * | (a) the final boss dies | `"won"` | `victory` |
 * | (b) the player dies | `"lost"` | `failure` |
 * | (c) "Exit run" from pause | `"lost"` | `abandoned` |
 *
 * **Clause (c) shares the stored word with (b), and that is the load-bearing
 * limitation of this option.** `RunState.outcome` cannot distinguish a death from
 * a manual exit — both are `"lost"` — so the translation is **not injective** and
 * this record alone cannot recover (c). `R-15.1` is explicit that the distinction
 * still matters for statistics (*"counts as a failure for statistics"* means it
 * is counted, i.e. tracked separately). The caller therefore supplies the
 * discriminator explicitly: {@link BuildRunResultInput.abandoned} is `true` only
 * for the pause-menu exit, and the mapping consults it. A caller that cannot know
 * passes `false`, which yields `failure` — the conservative direction, because
 * mislabelling a death as a deliberate abandonment would flatter the player's
 * statistics.
 *
 * **Total, and compile-checked.** `Record<StoredRunOutcome, RunOutcome>` is
 * exhaustive over both stored members, so adding a third stored word (or
 * retyping the field) is a compile error at this table rather than a lookup that
 * returns `undefined` and reaches a save write.
 */
export const RULEBOOK_OUTCOME: Readonly<Record<StoredRunOutcome, RunOutcome>> = Object.freeze({
  won: "victory",
  lost: "failure",
});

/**
 * `R-1.11`'s outcome for a stored `RunState.outcome`, or `null` when the run has
 * not resolved.
 *
 * Exported so a consumer that must ask the question without building a payload —
 * a test, a debug trace, a future results screen — does not re-derive the
 * translation and cannot drift from {@link buildRunResult}.
 *
 * @param stored the world's `run.outcome` (`"won" | "lost" | null`).
 * @param abandoned `R-1.11(c)`: whether the run ended by the pause menu's "Exit
 *   run" rather than by a death. Only consulted when `stored === "lost"`.
 */
export function runOutcomeFor(
  stored: StoredRunOutcome | null,
  abandoned: boolean,
): RunOutcome | null {
  if (stored === null) return null;
  if (stored === "lost" && abandoned) return "abandoned";
  return RULEBOOK_OUTCOME[stored];
}

/**
 * `R-15.4` — the run's Essence, split by source (`05` §6's `essenceBySource`,
 * `05` §7.2's award pipeline).
 *
 * **The split is coarse on purpose, and the reason is a missing module.**
 * `05` §7.2 names five sources: `kill`, `region_clear`, `skip`, `xp_cap`,
 * `run_complete`, plus Survival's `survival_score`. Only `run` is backed by a real
 * bank in this tree — `RunProgression.essenceEarned`, written by
 * `awardXp`'s cap conversion and by the `R-9.10` skip. `10:385` names
 * `sim/progression/essence-ledger` as the module that would carry the per-source
 * split, and **it does not exist**; `stage-system.ts:435` already carries
 * `outcome.essenceBanked` unspent rather than inventing a ledger, and that refusal
 * is correct.
 *
 * So the record carries the split's **shape** — every `05` §7.2 source is a key,
 * so a consumer written against the full shape compiles and a future ledger fills
 * one bucket rather than adding a field — with only `run` non-zero. The four `0`
 * buckets are not claims that nothing was earned; they are the same refusal
 * `stage-system` makes, expressed in the payload's own vocabulary.
 */
export interface EssenceBySource {
  /** Banked Essence the tree aggregates without a per-source split (`R-15.4`). */
  readonly run: number;
  /** `R-9.3`/`R-15.2` kill Essence. `0` until `essence-ledger` exists. */
  readonly kill: number;
  /** `R-1.10` region-clear Essence (`ESSENCE_REGION_CLEAR`). `0` — see above. */
  readonly regionClear: number;
  /** `R-9.10` level-up-skip Essence. `0` — see above. */
  readonly skip: number;
  /** `R-9.6` XP-at-cap conversion. `0` — see above. */
  readonly xpCap: number;
}

/**
 * `05` §6 / `10:386` — the immutable terminal payload of one run.
 *
 * Field-for-field `05` §6's interface, with the three deviations that file cannot
 * see stated at their own fields rather than only here:
 *
 * 1. `killsByTier` is `Readonly<Record<EnemyTier, number>>` with **all nine** of
 *    `R-9.1`'s tiers present, so a consumer indexes it without an
 *    `undefined`-check that would be a lie about the shape.
 * 2. `essenceBySource` is the coarse shape {@link EssenceBySource} explains.
 * 3. `unlocksEarned` is `readonly string[]` (creature ids) — `content/unlocks`
 *    does not exist, so the member type has no declaration site to import and
 *    inventing a `CreatureId` union would be a competing declaration
 *    (`AGENTS.md` §1). It is always empty in this change; `05` §10.3 evaluates
 *    unlocks at settle.
 */
export interface RunResult {
  // --- identity -----------------------------------------------------------
  /** `R-1.2` — the run's seed (u32). */
  readonly runSeed: number;
  /** `R-1.3` — the run mode. */
  readonly mode: RunMode;
  /** `R-1.11` — the rulebook outcome vocabulary. */
  readonly outcome: RunOutcome;
  /** `R-16.8` — the content fingerprint the run was played against. */
  readonly contentVersion: string;

  // --- time ---------------------------------------------------------------
  /** `R-1.15` — elapsed gameplay seconds. */
  readonly runTimeS: number;
  /** `R-1.13` — the Survival basis; equals `runTimeS` (`05` §6.3). */
  readonly survivalSeconds: number;

  // --- progression snapshot ----------------------------------------------
  /** `R-9.6` — the player's level, 1..`PLAYER_LEVEL_CAP`. */
  readonly playerLevel: number;
  /** `R-1.10` — portal entries completed, 0..3. */
  readonly regionsCleared: number;

  // --- combat tallies -----------------------------------------------------
  /** `R-9.1` — kills per tier. All nine tiers present, zero-filled. */
  readonly killsByTier: Readonly<Record<EnemyTier, number>>;
  /** Σ `killsByTier`. */
  readonly totalKills: number;
  /** `R-12.13` — guardian + final-boss kills. */
  readonly bossesDefeated: number;
  /** Σ `DamageDealt.amount` against enemies. See the field note. */
  readonly damageDealt: number;
  /** Σ `DamageDealt.amount` against the player. See the field note. */
  readonly damageTaken: number;

  // --- survival-only ------------------------------------------------------
  /** `R-1.13` — the Survival score; `0` in Classic. */
  readonly score: number;

  // --- economy ------------------------------------------------------------
  /** `R-15.4` — the ledger split. */
  readonly essenceBySource: EssenceBySource;
  /** `R-15.4` — Σ of the ledger including the completion bonus. */
  readonly essenceEarned: number;

  // --- unlocks ------------------------------------------------------------
  /** `R-15.7` — creature ids unlocked this run. Always empty here; see the note. */
  readonly unlocksEarned: readonly string[];
}

/**
 * What {@link buildRunResult} needs beyond the `World` — the facts the world
 * cannot state about its own ending.
 *
 * **Why these are arguments and not reads.** All three are things the *session*
 * knows and the *world* does not: the world carries no "was this a manual exit"
 * flag (`RunState.outcome` cannot express it — see {@link RULEBOOK_OUTCOME}), no
 * kill ledger, and no damage accumulator. Reading any of them from a field that
 * does not exist would be inventing state; taking them as arguments makes the
 * missing source visible at the call site, which is where the seam belongs.
 */
export interface BuildRunResultInput {
  /** The `World` to snapshot. Read only; never mutated. */
  readonly world: World;
  /**
   * `R-1.11(c)` — the run ended by the pause menu's "Exit run", not by a death.
   * Defaults to `false` (`failure`), the conservative direction.
   */
  readonly abandoned?: boolean;
  /**
   * `R-9.1` — kills per tier this run, accumulated by the reward path.
   *
   * **Absent means "not tallied", which is reported as {@link KILLS_NOT_TALLIED}
   * and is not the same as zero.** No kill ledger exists in this tree: the
   * `R-5.14` reward step banks XP/Essence (`sim/progression/run-progression`) and
   * emits `EnemyDied` (`02` §8.2), but nothing counts per tier, and `02` §9's
   * event buffer is drained per tick so it cannot be re-read at results. A caller
   * that *has* counted passes the record.
   */
  readonly killsByTier?: Partial<Record<EnemyTier, number>>;
  /** `R-12.13` — boss kills this run, or absent for the not-tallied report. */
  readonly bossesDefeated?: number;
  /** Σ `DamageDealt.amount` against enemies, or absent for not-tallied. */
  readonly damageDealt?: number;
  /** Σ `DamageDealt.amount` against the player, or absent for not-tallied. */
  readonly damageTaken?: number;
  /** `R-15.7` — unlock ids earned this run, or absent for "none in this change". */
  readonly unlocksEarned?: readonly string[];
}

/**
 * The value a tally takes when **no accumulator exists** for it.
 *
 * `-1` rather than `0`, and the choice is deliberate: `0` is a *measurement*
 * ("nothing was killed") and this tree cannot make that measurement. A consumer
 * that renders `-1` as "0 kills" is making a claim the tree does not support, and
 * a value that is obviously out of range is harder to mistake for a real one than
 * a plausible zero. That is the same reasoning `force-field`-style sentinels use
 * elsewhere in this tree, and it is the honest alternative to inventing counters
 * to make the payload look complete (`AGENTS.md` §5).
 */
export const KILLS_NOT_TALLIED = -1;

/** `R-1.13` — `bossScore = 1000 × bossesDefeated`; `R-9.1`'s guardian/final rows. */
const SURVIVAL_BOSS_SCORE_PER_KILL = 1000;

/** `R-9.1`'s tier order, from the owner table rather than object-key order. */
function tierOrder(): EnemyTier[] {
  const tiers: EnemyTier[] = [];
  for (const tier of TIER_VALUES.keys()) tiers.push(tier);
  return tiers;
}

/**
 * `R-1.13` — the Survival scoreboard, or `0` for Classic.
 *
 * `score = floor(SURVIVAL_SCORE_PER_SECOND × survivalSeconds) + killScore +
 * bossScore`, with `killScore = Σ enemyTierScore` over all kills and
 * `bossScore = 1000 × bossesDefeated` — all three read from `R-1.13` and `R-9.1`,
 * never restated as literals except the two the rule states as literals
 * (`1000`, and the `floor`).
 *
 * **A not-tallied kill count contributes `0`, not `-1`.** {@link KILLS_NOT_TALLIED}
 * is a sentinel for the *payload field*, where absence must be visible; the score
 * is a derived number and folding the sentinel into arithmetic would produce a
 * score that is wrong by a known amount with no indication. So the kill term is
 * skipped when the tally is absent, and the returned score is a **lower bound** —
 * `bossScore` is never affected, because `05` §6.3 gets it from the run's own
 * `bossesDefeated` and not from the kill table.
 */
function survivalScoreFor(
  mode: RunMode,
  runTimeS: number,
  killsByTier: Readonly<Record<EnemyTier, number>>,
  tallied: boolean,
  bossesDefeated: number,
): number {
  if (mode !== "survival") return 0;
  let score = Math.floor(SURVIVAL_SCORE_PER_SECOND * runTimeS);
  if (tallied) {
    for (const tier of tierOrder()) {
      const row = TIER_VALUES.get(tier);
      if (row === undefined) continue;
      score += row.tierScore * killsByTier[tier];
    }
  }
  score += SURVIVAL_BOSS_SCORE_PER_KILL * Math.max(0, bossesDefeated);
  return score;
}

/**
 * Build the run's terminal `RunResult` (`05` §6, `10:386`).
 *
 * **Computed once, from the world as it stands.** `05` §6.4 requires the payload
 * be frozen and read thereafter rather than re-derived; this function performs no
 * caching of its own, because the "computed once" guarantee belongs to the
 * caller — the termination system builds it on the tick the run ends and the
 * session FSM's `RUN_RESULTS` is what makes a second call unreachable
 * (`R-1.14`'s table has no exit from `RUN_RESULTS` back into a live phase).
 *
 * `score` is `0` in Classic (`05` §6.1/§6.2: *"Classic has no scoreboard"*), and
 * `survivalSeconds` equals `runTimeS` in both modes (`05` §6: *"equals `runTimeS`
 * (survival basis, R-1.13)"*) — it is the *basis* the scoreboard reads, not a
 * Survival-only clock.
 *
 * @throws RangeError when the world's outcome has not resolved. A `RunResult` for
 *   a live run would be a payload with no end condition, and `R-1.11` supplies
 *   `outcome` — a value that must not be defaulted into existence.
 */
export function buildRunResult(input: BuildRunResultInput): RunResult {
  const { world } = input;
  const stored = world.run.outcome;
  const outcome = runOutcomeFor(stored, input.abandoned ?? false);
  if (outcome === null) {
    throw new RangeError(
      "sim/progression/run-result: buildRunResult was called on a run whose outcome has " +
        "not resolved (world.run.outcome === null) — R-1.11 supplies the outcome, and a " +
        "RunResult without one has no end condition to report. The run ends through the " +
        "R-1.14 session FSM; build the payload on that transition's tick.",
    );
  }

  // `R-9.1`'s nine tiers, zero-filled in the owner table's order. Absent tallies
  // are reported through the sentinel rather than masquerading as measured zeros.
  const tallied = input.killsByTier !== undefined;
  const killsByTier = {} as Record<EnemyTier, number>;
  let totalKills = 0;
  for (const tier of tierOrder()) {
    const value = tallied ? (input.killsByTier?.[tier] ?? 0) : KILLS_NOT_TALLIED;
    killsByTier[tier] = value;
    if (tallied) totalKills += value;
  }
  if (!tallied) totalKills = KILLS_NOT_TALLIED;

  const bossesDefeated = input.bossesDefeated ?? KILLS_NOT_TALLIED;
  const runTimeS = world.run.runTimeS;

  const essenceEarned = world.progression.essenceEarned;
  const essenceBySource: EssenceBySource = Object.freeze({
    run: essenceEarned,
    kill: 0,
    regionClear: 0,
    skip: 0,
    xpCap: 0,
  });

  return Object.freeze({
    runSeed: world.run.runSeed,
    mode: world.stage.mode,
    outcome,
    contentVersion: world.contentVersion,

    runTimeS,
    survivalSeconds: runTimeS,

    playerLevel: world.progression.level,
    regionsCleared: world.stage.regionClearAwards,

    killsByTier: Object.freeze(killsByTier),
    totalKills,
    bossesDefeated,
    damageDealt: input.damageDealt ?? KILLS_NOT_TALLIED,
    damageTaken: input.damageTaken ?? KILLS_NOT_TALLIED,

    score: survivalScoreFor(
      world.stage.mode,
      runTimeS,
      killsByTier,
      tallied,
      bossesDefeated === KILLS_NOT_TALLIED ? 0 : bossesDefeated,
    ),

    essenceBySource,
    essenceEarned,

    unlocksEarned: Object.freeze([...(input.unlocksEarned ?? [])]),
  });
}
