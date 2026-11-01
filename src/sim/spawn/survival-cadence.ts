/**
 * `sim/spawn/survival-cadence` — `R-1.12`'s Survival cadence: the periodic boss
 * (`SURVIVAL_BOSS_PERIOD_S`) and its cycle order, plus the elite window's
 * cadence entry point.
 *
 * **Why this module exists.** `spawn-director.ts` (M4, frozen and reviewed)
 * declares `06` §7.8's `nextSurvivalBossAtS` and `bossCycleIndex` fields, but its
 * per-tick body advances neither: the elite window is stepped, and `R-1.12`'s
 * *"a periodic boss spawns every `SURVIVAL_BOSS_PERIOD_S`"* has no implementation
 * behind it. That gap is exactly the slice `15` §6's serialization note leaves to
 * M5 — *"the Survival cadence only"* — so it is filled **here**, in a new file,
 * and the director's own body is untouched (`task-9`: append-only on
 * `src/sim/spawn/**`).
 *
 * **The director is not modified, and must not be.** `spawn-director.ts` is
 * shared M2 → M3 → M4 → M5 and M4's behaviour is frozen; a change to its
 * per-tick body would be a review round on M4's code. This module therefore
 * *consumes* the director's declared state (`createSurvivalCadenceState` seeds
 * from it) rather than editing it. The one line added to `spawn-director.ts` is
 * a doc-comment pointer recording where the cadence lives; no function body,
 * signature or export there changed.
 *
 * **Constants are read from their owner** (`AGENTS.md` §1). `SURVIVAL_BOSS_PERIOD_S`,
 * `SURVIVAL_BOSS_CYCLE`, `SURVIVAL_ELITE_PERIOD_S`, `SURVIVAL_ELITE_WINDOW_S` and
 * `SURVIVAL_ELITE_BUDGET_MULT` are declared once in
 * `content/balance/wave-constants.ts`; `SURVIVAL_BOSS_ENRAGE_AFTER_S` in
 * `content/bosses/constants.ts`. This module restates **none** of them and
 * declares no balance constant of its own.
 *
 * **Determinism (`R-16.3`, `AGENTS.md` §4).** Time enters only as the tick
 * counter, and the formulas here are exact IEEE-754 `+ - * /` (the `R-16.6`
 * allow-list) — so `stepSurvivalBossCadence` is step-size independent: one 360 s
 * call and 360 one-second calls produce the same cadence. No `Math.random`, no
 * `Date.now`, no wall clock, no `performance.now()`, no `Array.sort`, no
 * iteration-order dependence (the cycle is indexed, never iterated), and no
 * transcendental. No allocation on the hot path: `stepSurvivalBossCadence`
 * writes into a caller-owned reused result record, matching
 * `stepSpawnDirector`'s no-allocation contract.
 */

import {
  SURVIVAL_BOSS_CYCLE,
  SURVIVAL_BOSS_PERIOD_S,
  SURVIVAL_ELITE_PERIOD_S,
  SURVIVAL_ELITE_WINDOW_S,
  type SurvivalBossId,
} from "@/content/balance";
import { SURVIVAL_BOSS_ENRAGE_AFTER_S } from "@/content/bosses";
import type { RunMode } from "@/core/content-enums";
import { stepSurvivalEliteWindow, survivalEliteWindowMult } from "./wave-controller";
import { difficulty } from "./difficulty";

/**
 * The cycle entry union, re-published from its owner.
 *
 * Deliberately an alias and not a redeclaration: the ids are
 * `content/balance`'s data (`R-1.12`), and a second union here would be the
 * duplicate-declaration defect `AGENTS.md` §1 names.
 */
export type SurvivalBossCycleId = SurvivalBossId;

/**
 * `R-1.12` — the boss id at a position in `SURVIVAL_BOSS_CYCLE`, wrapping.
 *
 * **Cycle order is the rule's**, and it is data: *"drawn in cycle order from
 * `[guardian_rootbeast, finalboss_rootheart]`"*. The index wraps rather than
 * running off the end, so the cadence is endless — which is what an endless
 * mode requires and what `R-1.12`'s missing victory state implies.
 *
 * A negative index is clamped to the head rather than producing `undefined`, for
 * the same reason `difficulty.ts`'s `regionMult` clamps a negative region index:
 * no legal run produces one, and a total function invents no value. This keeps
 * the lookup exhaustive at compile time and defined at runtime, without a branch
 * on any content `kind`/`type` discriminator (`NS-1`) — it is arithmetic on an
 * index into a declared list.
 */
export function survivalBossForCycleIndex(cycleIndex: number): SurvivalBossCycleId {
  const head = SURVIVAL_BOSS_CYCLE[0];
  if (!(cycleIndex > 0)) return head; // also catches NaN, like `regionMult`'s guard
  const length = SURVIVAL_BOSS_CYCLE.length;
  const wrapped = cycleIndex % length;
  return SURVIVAL_BOSS_CYCLE[wrapped] ?? head;
}

/** `R-1.12` — the first boss in the cycle, by the rule's own order. */
export function survivalBossOrderHead(): SurvivalBossCycleId {
  return SURVIVAL_BOSS_CYCLE[0];
}

/**
 * `R-1.12` — `SURVIVAL_BOSS_ENRAGE_AFTER_S`, read from its `content` owner.
 *
 * Survival's enrage timer is a balance value (`src/content/bosses/constants.ts`),
 * so the sim reads it downward (`AGENTS.md` §3) instead of restating `240`. This
 * accessor exists so the cadence's tests assert the *import* rather than a copy,
 * and so there is one named place the number enters `sim`.
 */
export function survivalBossEnrageAfterS(): number {
  return SURVIVAL_BOSS_ENRAGE_AFTER_S;
}

/**
 * `R-1.12`'s Survival cadence, as mutable state.
 *
 * It **mirrors** the two boss fields `06` §7.8 already declares on
 * `SpawnDirectorState` (`nextSurvivalBossAtS`, `bossCycleIndex`) and the elite
 * window, so a caller that owns a director state can drive the cadence through
 * {@link createSurvivalCadenceState} without the director's body changing. It
 * adds only what the director's shape lacks and the cadence needs: the boss
 * counter and the run time the last boss was due at.
 *
 * Every field is a number or a boolean or the window's two fields, so the
 * `R-16.5` state hash stays total.
 */
export interface SurvivalCadenceState {
  /** `R-1.12` — the runner's mode; Classic never runs this cadence. */
  mode: RunMode;
  /** `R-1.12`'s elite window (`06` §7.8). */
  eliteWindow: { active: boolean; remainingS: number };
  /** Seconds accumulated toward `SURVIVAL_ELITE_PERIOD_S` (`R-1.12`). */
  survivalElitePeriodS: number;
  /** The `R-1.12` multiplier in force this tick: the window's, else `1.0`. */
  eliteWindowMult: number;
  /** Run seconds at which the next boss is due (`R-1.12`). */
  nextSurvivalBossAtS: number;
  /** Index into `SURVIVAL_BOSS_CYCLE` for the next boss (`R-1.12`). */
  bossCycleIndex: number;
  /** How many periodic bosses this run has spawned (diagnostic, hashed). */
  bossesSpawned: number;
}

/**
 * The per-call boss result, as caller-owned scratch.
 *
 * A struct-free result would need four return values and a fresh object per call
 * would allocate on the hot path (`AGENTS.md` §4), so the caller allocates this
 * once and passes it back in — the same shape as `WaveThrottle`.
 *
 * **It carries no Essence field.** `R-1.12`: *"Bosses do not award region
 * Essence."* That is why the absence is structural rather than a runtime zero.
 */
export interface SurvivalBossAdvance {
  /** Whether a boss is due at the current run time. */
  spawned: boolean;
  /** The id drawn in cycle order; meaningless when {@link spawned} is false. */
  bossId: SurvivalBossCycleId;
  /** How many periods this call crossed (0 when none). */
  count: number;
  /** `D(t)` at spawn, for `sim/boss`'s `R-12.11` `scaleBossStats`. */
  difficultyScalar: number;
  /** The run second the reported boss spawned at, for diagnostics and tests. */
  spawnedAtS: number;
}

/**
 * Builds a fresh cadence state for a run.
 *
 * `nextSurvivalBossAtS` starts at `SURVIVAL_BOSS_PERIOD_S`, so the **first** boss
 * lands at `t = SURVIVAL_BOSS_PERIOD_S` — `R-1.12`'s *"every
 * `SURVIVAL_BOSS_PERIOD_S`"* from run start, not one period late.
 *
 * When a director state is passed, the cycle index is **adopted** from it: the
 * director is `06` §7.8's shape owner, so its declared value wins over this
 * module's default (`AGENTS.md` §1 — the owner wins and the consumer conforms).
 */
export function createSurvivalCadenceState(director?: {
  readonly bossCycleIndex: number;
  readonly mode: RunMode;
}): SurvivalCadenceState {
  return {
    mode: director?.mode ?? "survival",
    eliteWindow: { active: false, remainingS: 0 },
    survivalElitePeriodS: 0,
    eliteWindowMult: 1.0,
    // Since tick 0, a boss is due at each multiple of the period.
    nextSurvivalBossAtS: SURVIVAL_BOSS_PERIOD_S,
    bossCycleIndex: director?.bossCycleIndex ?? 0,
    bossesSpawned: 0,
  };
}

/** Builds the reusable result record. Allocated once per run, never per tick. */
export function createSurvivalBossAdvance(): SurvivalBossAdvance {
  return {
    spawned: false,
    bossId: survivalBossOrderHead(),
    count: 0,
    difficultyScalar: 1.0,
    spawnedAtS: 0,
  };
}

/**
 * `R-1.12` — `true` when a boss is due at `runTimeS`.
 *
 * A pure predicate over two numbers, so it is testable without driving a run and
 * so the caller can ask the question without advancing anything. The comparison
 * is `>=` at the boundary: the rule says *"every `SURVIVAL_BOSS_PERIOD_S`"*, and
 * the interval is closed at its start — the boss due at 180 s is due at exactly
 * 180 s, not at 180 s plus a tick.
 */
export function survivalBossDue(state: SurvivalCadenceState, runTimeS: number): boolean {
  return state.mode === "survival" && runTimeS >= state.nextSurvivalBossAtS;
}

/**
 * `R-1.12` — advances the periodic boss cadence to `runTimeS`, filling `out`.
 *
 * The cadence is **step-size independent**: it compares run time against the
 * next due time and advances that by whole periods, so one call spanning six
 * periods reports six bosses and 360 one-tick calls report the same six. A
 * single-step implementation would lose five of them — the same defect
 * `stepWaveClock`'s `consumeWaveTime` exists to avoid, solved here arithmetically
 * because the period is fixed.
 *
 * The loop is bounded by `SURVIVAL_BOSS_CYCLE.length`-independent arithmetic: it
 * advances `nextSurvivalBossAtS` by whole periods and terminates because the due
 * time strictly increases. No allocation; writes only `out` and `state`.
 *
 * **Classic never advances.** `R-1.12` scopes this cadence to `RUN_MODE_SURVIVAL`
 * and Classic's gate bosses are `R-1.8`'s, so a Classic call is a no-op that
 * reports `spawned: false` and leaves the cycle index and due time untouched.
 *
 * The difficulty scalar returned is `D(t)` at the **last** boss's spawn time, as
 * `R-12.11` requires (*"in Survival, `D(t)` at spawn"*). It is read through
 * `difficulty()` — the `R-11.5` owner — by the caller; this function records the
 * run second so the caller can evaluate `D` there without a second clock.
 */
export function stepSurvivalBossCadence(
  state: SurvivalCadenceState,
  mode: RunMode,
  dtTicks: number,
  runTimeS: number,
  out?: SurvivalBossAdvance,
): SurvivalBossAdvance {
  const result = out ?? createSurvivalBossAdvance();
  result.spawned = false;
  result.count = 0;
  result.difficultyScalar = 1.0;
  result.spawnedAtS = 0;
  result.bossId = survivalBossForCycleIndex(state.bossCycleIndex);

  if (mode !== "survival" || dtTicks <= 0) return result;

  // `R-1.12`'s period is a fixed run-time interval, so the number of periods
  // elapsed is exact arithmetic rather than a per-tick accumulator — this is what
  // makes one large call and many small calls agree.
  const due = state.nextSurvivalBossAtS;
  if (runTimeS < due) return result;

  const periods = Math.floor((runTimeS - due) / SURVIVAL_BOSS_PERIOD_S) + 1;

  // Draw the ids in cycle order, one per period, advancing the index each time.
  // The **last** period crossed is the boss this tick reports; the earlier ones
  // are counted so a large step cannot silently lose them.
  //
  // The starting index is normalised through `survivalBossForCycleIndex`'s own
  // clamp *position*, so a negative or `NaN` index cannot leave `-0` (or a
  // garbage modulo) in the state: `%` on a negative operand yields `-0`, which
  // is a valid number but not a valid array index, and `R-16.5`'s hash would
  // then record a state the next read cannot index. Normalising here keeps every
  // stored index in `[0, SURVIVAL_BOSS_CYCLE.length)`.
  let index = state.bossCycleIndex;
  if (!(index >= 0))
    index = 0; // also catches `NaN` and `-0`
  else index %= SURVIVAL_BOSS_CYCLE.length;

  let lastId: SurvivalBossCycleId = result.bossId;
  for (let i = 0; i < periods; i += 1) {
    lastId = survivalBossForCycleIndex(index);
    index += 1;
  }

  // The run second the reported boss was due at — the last period boundary this
  // call crossed, not the (later) current run time.
  const spawnedAtS = due + (periods - 1) * SURVIVAL_BOSS_PERIOD_S;

  state.bossCycleIndex = index % SURVIVAL_BOSS_CYCLE.length;
  state.bossesSpawned += periods;
  state.nextSurvivalBossAtS = due + periods * SURVIVAL_BOSS_PERIOD_S;

  result.spawned = true;
  result.count = periods;
  result.bossId = lastId;
  result.spawnedAtS = spawnedAtS;
  // `R-12.11`: `D(t)` at spawn. Read through `difficulty()` — the `R-11.5` owner
  // — never re-derived, and evaluated at the boss's own spawn second so a large
  // step scales each boss by the `D` that applied when it appeared.
  result.difficultyScalar = difficulty({
    runTimeS: spawnedAtS,
    regionIndex: 0, // Survival has no region term (`R-11.5`); fixed at 1.0.
    playerLevel: 1,
    setting: "normal",
  });
  return result;
}

/**
 * `R-1.12` — advances the Survival elite window by `dtTicks` and records the
 * multiplier in force.
 *
 * A thin wrapper over `stepSurvivalEliteWindow` (which owns the arithmetic and
 * the `SURVIVAL_ELITE_PERIOD_S`/`_WINDOW_S` reads) so the cadence has **one**
 * entry point that keeps {@link SurvivalCadenceState.eliteWindowMult} consistent
 * with the window it describes. Storing the multiplier rather than recomputing it
 * at each read is what keeps `R-1.12`'s `2.0` a single read of one declaration.
 *
 * Classic is a no-op: `R-1.7`'s elite *wave* is Classic's, not this window.
 */
export function stepSurvivalEliteCadence(
  state: SurvivalCadenceState,
  dtTicks: number,
  mode: RunMode = state.mode,
): number {
  if (mode !== "survival" || dtTicks <= 0) {
    state.eliteWindowMult = 1.0;
    return state.survivalElitePeriodS;
  }

  state.survivalElitePeriodS = stepSurvivalEliteWindow(
    state.eliteWindow,
    dtTicks,
    state.survivalElitePeriodS,
  );
  state.eliteWindowMult = survivalEliteWindowMult(state.eliteWindow.active);
  return state.survivalElitePeriodS;
}

/**
 * `R-1.12` — the elite window's period and duration, read from their owner.
 *
 * Exposed as a pair so a caller (or a test) asserts the cadence against the
 * **declaration site** rather than a re-typed literal, which is the duplicate
 * this milestone has produced three times already.
 */
export function survivalEliteCadenceConstants(): {
  readonly periodS: number;
  readonly windowS: number;
} {
  return { periodS: SURVIVAL_ELITE_PERIOD_S, windowS: SURVIVAL_ELITE_WINDOW_S };
}
