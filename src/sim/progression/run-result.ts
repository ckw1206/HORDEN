/**
 * `sim/progression/run-result` — the immutable terminal payload a run produces
 * (`10-modules.md` §3.1's `sim/progression`; exports `RunResult`,
 * `buildRunResult`; rule IDs `01` R-1.11, R-1.13, R-1.15, R-15.4).
 *
 * **What this file is for.** It owns `RunResult`/`buildRunResult`
 * (`10` §3.1's `sim/progression`). `05-progression-meta.md` §6 declares the payload's shape in full,
 * `02` §8.2's `RunEnded` marks the run's end, and `12-save.md`'s settle
 * transaction consumes the payload; this module is what constructs one, so a
 * replay has something terminal to end with.
 *
 * ## The vocabulary question, and the option taken (i)
 *
 * `R-1.11` fixes the run-outcome vocabulary as **`victory` | `failure` |
 * `abandoned`**, and `02` §8.2's `RunEnded` row is the same three strings
 * (*"the event catalogue is owned by `02` §8.2"* — `AGENTS.md` §1: consumers
 * conform, the owner is never edited).
 *
 * The tree's own `RunState.outcome` is declared at `sim/bootstrap.ts` as:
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
 * **The remaining divergence is the field's type declaration.**
 * `RunState.outcome` says `"won" | "lost"` while `R-1.11` says
 * `victory`/`failure`. Retyping the field to {@link RunOutcome} and deleting
 * {@link RULEBOOK_OUTCOME} would reconcile it; translating at the boundary is the
 * smaller reversible option (`AGENTS.md` §8).
 *
 * `stage-system.ts` is the **anti-pattern this avoids**: it ships the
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
 * - **It does not bank Essence.** The ledger (`./essence-ledger`) is written as
 *   awards happen and settled once by {@link finalizeRunEssence}; this module only
 *   reads it into the payload.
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
// the `tier-values` leaf — the same path `sim/boss/boss-rewards.ts` uses for
// this exact table.
import { TIER_VALUES } from "@/content/enemies";
import type { World } from "../bootstrap";
import type { RunLootLedger } from "@/core/contracts";
import { lootLedgerSnapshot } from "../loot";
// `R-1.13`'s scoreboard constant, from its single declaration site in this
// module's own subtree (`./constants`) rather than restated here (`AGENTS.md` §1).
import { SURVIVAL_SCORE_PER_SECOND } from "./constants";
import { evaluateUnlocks } from "./unlock-eval";
import {
  ESSENCE_SOURCES,
  essenceFor,
  settleRunEssence,
  type EssenceSource,
} from "./essence-ledger";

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
 * `R-15.4` — the run's Essence split, one field per ledger source
 * (`world.progression.essenceLedger`, in {@link ESSENCE_SOURCES} order), in the shape
 * `core/contracts`' `EssenceBySourceSummary` freezes. Σ of the nine fields is
 * `essenceEarned` on every outcome.
 */
export interface EssenceBySource {
  /** `R-9.3`/`R-15.2` — kill Essence of non-elite enemies. */
  readonly kill: number;
  /** `R-9.3` — elite-tier kill Essence. */
  readonly elite: number;
  /** `R-15.12` — guardian and final-boss Essence. */
  readonly boss: number;
  /** `R-1.10` region-clear Essence (`ESSENCE_REGION_CLEAR`). */
  readonly regionClear: number;
  /** `R-9.10` level-up-skip Essence. */
  readonly skip: number;
  /** `R-9.6` XP-at-cap conversion. */
  readonly xpCap: number;
  /** `R-15.3` run-completion bonus. */
  readonly runComplete: number;
  /** `R-15.6` Survival scoreboard Essence. */
  readonly survivalScore: number;
  /** `R-19.13` round-event Essence. */
  readonly roundEvent: number;
}

/**
 * `05` §6 / `10` §3.1 — the immutable terminal payload of one run.
 *
 * Field-for-field `05` §6's interface, with the three deviations that file cannot
 * see stated at their own fields rather than only here:
 *
 * 1. `killsByTier` is `Readonly<Record<EnemyTier, number>>` with **all nine** of
 *    `R-9.1`'s tiers present, so a consumer indexes it without an
 *    `undefined`-check that would be a lie about the shape.
 * 2. `essenceBySource` is the nine-way ledger split {@link EssenceBySource}
 *    names, one field per source.
 * 3. `unlocksEarned` is `readonly string[]` (creature ids) — `content/unlocks`
 *    does not exist, so the member type has no declaration site to import and
 *    inventing a `CreatureId` union would be a competing declaration
 *    (`AGENTS.md` §1). {@link unlocksEarnedFor} evaluates `R-15.7`'s two rules.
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
  /** `R-15.7` — creature ids unlocked this run (`aquafin`, `thornback`). */
  readonly unlocksEarned: readonly string[];

  // --- loot ---------------------------------------------------------------
  /** `R-23.14` — what the run collected, credited at the settle on every outcome. */
  readonly loot: RunLootLedger;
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
   * `R-9.1` — kills per tier this run, accumulated by the reward path (the run's
   * `RunProgression.killsByTier`).
   *
   * **Absent means "not tallied", which is reported as {@link KILLS_NOT_TALLIED}
   * and is not the same as zero.** A caller that builds a payload without a run
   * behind it (a test, a lab) omits the record; the termination system always
   * passes the run's own tally.
   */
  readonly killsByTier?: Partial<Record<EnemyTier, number>>;
  /** `R-12.13` — boss kills this run, or absent for the not-tallied report. */
  readonly bossesDefeated?: number;
  /** Σ `DamageDealt.amount` against enemies, or absent for not-tallied. */
  readonly damageDealt?: number;
  /** Σ `DamageDealt.amount` against the player, or absent for not-tallied. */
  readonly damageTaken?: number;
  /** `R-15.7` — unlock ids earned this run, or absent for none. */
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
 * Build the run's terminal `RunResult` (`05` §6).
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
  const ledger = {} as Record<EssenceSource, number>;
  for (const source of ESSENCE_SOURCES) ledger[source] = essenceFor(world.progression, source);
  const essenceBySource: EssenceBySource = Object.freeze({
    kill: ledger.kill,
    elite: ledger.elite,
    boss: ledger.boss,
    regionClear: ledger.regionClear,
    skip: ledger.skip,
    xpCap: ledger.xpCap,
    runComplete: ledger.runComplete,
    survivalScore: ledger.survivalScore,
    roundEvent: ledger.roundEvent,
  });

  return Object.freeze({
    runSeed: world.run.runSeed,
    mode: world.stage.mode,
    outcome,
    contentVersion: world.contentVersion,

    runTimeS,
    survivalSeconds: runTimeS,

    playerLevel: world.progression.level,
    regionsCleared: regionsClearedFor(world, outcome),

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

    loot: lootLedgerSnapshot(world.loot),
  });
}

/** `R-1.10` — portal entries in a Classic run; the final region adds the third clear. */
const CLASSIC_REGIONS = 3;

/**
 * `05` §6.1-§6.3 — regions cleared: the portal entries made, plus the final region
 * on a Classic victory (`regionsCleared = 3`, the basis of the completion bonus,
 * `R-15.3`). Survival has no regions (`R-1.12`).
 */
export function regionsClearedFor(world: World, outcome: RunOutcome): number {
  if (world.stage.mode !== "classic") return 0;
  const entries = world.stage.regionClearAwards;
  return outcome === "victory" ? Math.min(CLASSIC_REGIONS, entries + 1) : entries;
}

/**
 * `R-15.7` - creature ids a run unlocks: `aquafin` once a Guardian has died
 * (victory, failure or abandoned alike), `thornback` on a Classic victory.
 * Returned in the rule table's order.
 */
export function unlocksEarnedFor(
  killsByTier: Readonly<Partial<Record<EnemyTier, number>>>,
  mode: RunMode,
  outcome: RunOutcome,
): readonly string[] {
  return evaluateUnlocks({ killsByTier, mode, outcome });
}

/**
 * Settle the run's end-of-run Essence (`R-15.3`, `R-15.6`, `R-15.10`) on
 * `world.progression`, once, using the run's own tallies. Call it on the tick the
 * run ends and before {@link buildRunResult}, so the payload reads the settled
 * ledger. A second call changes nothing (`05` §7.3).
 */
export function finalizeRunEssence(world: World, abandoned: boolean): void {
  const outcome = runOutcomeFor(world.run.outcome, abandoned);
  if (outcome === null) return;
  const run = world.progression;
  const mode = world.stage.mode;
  settleRunEssence(run, {
    mode,
    outcome,
    regionsCleared: regionsClearedFor(world, outcome),
    score: survivalScoreFor(mode, world.run.runTimeS, run.killsByTier, true, run.bossesDefeated),
  });
}
