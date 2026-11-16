/**
 * `sim/boss/boss-fsm` — the boss state machine (`06` §9.2, `R-12.2`–`R-12.5`,
 * `R-12.7`, `R-12.9`, `R-12.11`; L2, `10` §3.1's `sim/boss`, `15` §5).
 *
 * **The states** (`R-12.2`, `06` §9.2's table):
 *
 * ```
 * DORMANT ──trigger──► INTRO ──intro end──► ACTIVE ⇄ PHASE_TRANSITION
 *                                             │
 *                                        HP <= 0
 *                                             ▼
 *                                            DEAD
 * ```
 *
 * Every entry condition, exit and paused/playable semantic below is read off
 * `06` §9.2's table, one row at a time; where a row's wording matters it is quoted
 * in the function it governs.
 *
 * **THE DETERMINISM REQUIREMENT THIS FILE EXISTS TO HOLD (`R-16.3`, `06` §10.3).**
 * A boss's `windup` / `active` / `recovery` windows and its phase timers are the
 * most natural place in this codebase to reach for a clock, and reaching for one
 * is the single most likely way to fail M4's headline gate (*"boss FSM steps
 * deterministically"*). **There is no clock read anywhere in this module, and
 * there must never be one**: every window is a **tick count** decremented by
 * `dtTicks`, and every comparison is integer arithmetic on ticks. `R-12.6` says
 * the same thing from the design side — *"Every boss attack declares windup /
 * active / recovery **in ticks** (authored in seconds, converted)"*.
 *
 * **Step-testability (`06` §9.2).** *"The boss FSM is a pure function of
 * `(state, world)` advanced by `stepBoss(state, world, dtTicks)`, step-testable
 * and hashed (R-16.5)."* This module therefore exports a state record, a
 * constructor and a step function — no DOM, no render, no `Sim` handle, no
 * module-global mutable state. The `BossWorldView` it reads is a **narrow
 * structural interface**, so a unit test drives the whole FSM without building a
 * world, and the registered `BossSystem` supplies the real one.
 *
 * **Enrage is not a state (`06` §9.2).** *"Enrage (R-12.7) is not a separate
 * state — it is a flag set on entering phase 3 … that mutates speed, interval,
 * and windups monotonically for the encounter."* So `enraged` is a field, it is
 * set once, and it is never cleared.
 */

import { secondsToTicks } from "@/core/time";
// Imported from `sim/lifecycle`, not the `sim/combat` barrel: this subtree is
// reached from `sim/combat/component-stores` (it constructs the `Boss` store),
// so reaching back up into `sim/combat` closed an IR-8 cycle.
import { DEATH_DURATION_TICKS } from "@/sim/lifecycle";
import type { BossDef, BossPhaseDef } from "@/content/bosses";
import {
  BOSS_INTRO_S,
  BOSS_MIN_WINDUP_S,
  BOSS_PHASE_COUNT,
  BOSS_PHASE_THRESHOLDS,
  BOSS_TRANSITION_S,
  ENRAGE_INTERVAL_MULT,
  ENRAGE_SPEED_MULT,
  ENRAGE_WINDUP_MULT,
  SURVIVAL_BOSS_ENRAGE_AFTER_S,
} from "@/content/bosses";

/**
 * `R-12.2`'s top-level states. The union is the FSM's whole vocabulary, so a
 * consumer that branches on it must handle every member and the compiler says so.
 */
export type BossState = "DORMANT" | "INTRO" | "ACTIVE" | "PHASE_TRANSITION" | "DEAD";

/** `R-12.2`'s states as a runtime list, in `06` §9.2's transition order. */
export const BOSS_STATES: readonly BossState[] = [
  "DORMANT",
  "INTRO",
  "ACTIVE",
  "PHASE_TRANSITION",
  "DEAD",
];

/** The windows of a move selection, in `06` §10.2 step 3's order. */
export type MovePhase = "none" | "windup" | "active" | "recovery";

/**
 * The narrow world view the FSM reads (`06` §9.2's `world`). **Deliberately
 * structural, not the concrete `World`**: a unit test constructs one inline, and
 * the registered system adapts the real world to it. The FSM must not be able to
 * reach anything outside this — that is what keeps it pure and step-testable.
 */
export interface BossWorldView {
  /** The monotonically increasing tick counter (`R-1.1`); the FSM's only clock. */
  readonly tick: number;
  /** Whether the encounter trigger has fired (`R-13.6`-style gate, `06` §9.2). */
  readonly triggerFired: boolean;
  /** The player's distance from the boss, in metres (`06` §10.2 step 1). */
  readonly distanceToPlayer: number;
  /** Whether the player is alive; a dead player ends the encounter's pressure. */
  readonly playerAlive: boolean;
  /**
   * The `reduceMotion` flag (`R-14.11`). It reaches the sim through exactly one
   * documented exception — the `BOSS_INTRO` duration (`R-4.6`, `R-12.9`) — and it
   * is read from run config at run start, never from the DOM mid-run.
   */
  readonly reduceMotion: boolean;
  /** Elapsed gameplay seconds (`R-1.15`), for `R-12.7`'s Survival enrage clock. */
  readonly runTimeS: number;
  /**
   * Seconds the encounter has been `ACTIVE`, supplied only in Survival (`R-12.7`: surviving
   * `SURVIVAL_BOSS_ENRAGE_AFTER_S` enrages the boss). Absent in Classic, where phase 3 alone enrages.
   */
  readonly survivalElapsedS?: number;
}

/**
 * One boss's FSM state (`06` §9.2). Every field is a plain number or a string
 * from a closed union, so `sim/hash` folds it with no object identity involved —
 * `06` §10.3 requires exactly this: *"Its state (current move, phase of move,
 * remaining windows, per-move cooldowns) is hashed (R-16.5), so a boss replay is
 * reproducible from the input tape."*
 *
 * `TICKS_PER_SECOND`-derived windows are stored as **tick counts**, never
 * seconds, so a replayed tick sequence produces an identical count.
 */
export interface BossFsmState {
  /** The `R-12.2` top-level state. */
  state: BossState;
  /**
   * The current phase index, `1..BOSS_PHASE_COUNT` (`R-12.3`). Monotonic: it
   * only ever increases, which is what makes each phase *"entered only once"*.
   */
  phaseIndex: number;
  /** Current HP (`R-7.1`). The FSM reads it; the damage pipeline writes it. */
  health: number;
  /** Max HP, post-`R-12.11` scaling. The denominator of the phase thresholds. */
  maxHealth: number;
  /** Ticks remaining in the current top-level state's timer (`R-12.9`, `R-12.5`). */
  stateTicksLeft: number;
  /**
   * Ticks remaining in the current `DEAD` sequence (`R-7.6`'s
   * `DEATH_DURATION_S`). When it reaches 0 the boss despawns.
   */
  deathTicksLeft: number;
  /** `R-12.7`'s enrage flag. Set once on entering phase 3; never cleared. */
  enraged: boolean;
  /** The phase of the current move selection (`06` §10.2 step 3). */
  movePhase: MovePhase;
  /** Ticks remaining in the current move phase. Tick-counted, never a clock. */
  moveTicksLeft: number;
  /** The total ticks the current move phase began with, for `remainingFrac`. */
  moveTicksTotal: number;
  /** The move currently selected, or `null` when no move is in flight. */
  currentMoveId: string | null;
  /** Per-move cooldown, in ticks, parallel to the phase's `moves` array. */
  moveCooldowns: readonly number[];
  /**
   * The moves selected so far, in selection order (`06` §10.3). **This is the
   * `STREAM_SIM` draw's observable output**, and it is retained on the state so
   * the draw is *hashed* rather than discarded.
   *
   * Why it belongs here: `06` §10.3 requires the scheduler's state to be hashed
   * (`R-16.5`) *"so a boss replay is reproducible from the input tape"*. The
   * selected move influences later ticks through the cooldown table, but two
   * different seeds can converge to the same cooldown vector at a given tick —
   * so without the trace, a per-tick snapshot can be identical across seeds and
   * the determinism gate would be insensitive to the very draw it exists to
   * protect. The trace is a small bounded-by-encounter array, appended only on a
   * selection (not per tick), so it allocates nothing on the hot path.
   */
  selectedMoves: readonly string[];
  /** Whether the current move's telegraph has been emitted (`R-12.6`). */
  telegraphEmitted: boolean;
  /** `R-12.15`: the side the boss steered toward, `1` left, `-1` right, `0` none. */
  steerSide: number;
  /** `R-12.15`: ticks left on the steering commitment. */
  steerTicksLeft: number;
}

/**
 * The phase a boss is in, by index, from its record. Returns `undefined` for an
 * index outside the authored phases, which is the honest answer rather than a
 * clamped neighbour: the FSM never invents a phase the content did not author.
 */
export function phaseAt(def: BossDef, phaseIndex: number): BossPhaseDef | undefined {
  for (const phase of def.phases) {
    if (phase.index === phaseIndex) return phase;
  }
  return undefined;
}

/**
 * `R-12.3`'s threshold arithmetic: given current HP and max HP, the phase index
 * the boss *should* be in. Thresholds are `BOSS_PHASE_THRESHOLDS` of max HP —
 * crossing `<= 0.66` is phase 2, `<= 0.33` is phase 3.
 *
 * **This function returns a target, not a transition.** `R-12.3` allows **at
 * most one transition per tick**, so `stepBoss` compares this against the current
 * index and advances by exactly one when the target is ahead — never by the
 * difference. That is the negative case the `R-12.3` test asserts: HP driven far
 * past two thresholds in a single tick still yields **one** transition.
 */
export function targetPhaseIndex(health: number, maxHealth: number): number {
  if (maxHealth <= 0) return 1;
  const frac = health / maxHealth;
  let index = 1;
  for (let t = 0; t < BOSS_PHASE_THRESHOLDS.length; t += 1) {
    const threshold = BOSS_PHASE_THRESHOLDS[t]!;
    if (frac <= threshold) index = t + 2;
  }
  return index;
}

/**
 * Whether the boss is invulnerable in its current state (`R-12.5`, `R-7.5`,
 * `06` §9.2). Two states are invulnerable for two different reasons:
 * - `DORMANT` — `06` §9.2: *"nothing (invulnerable)"*, and the boss is *"absent
 *   from targeting"*. The encounter has not begun.
 * - `PHASE_TRANSITION` — `R-12.5`: *"it is invulnerable (i-frames, R-7.5) …
 *   No damage instance resolves during `PHASE_TRANSITION`."*
 *
 * `INTRO` is also invulnerable: `R-12.9` says the boss is *"dormant/invulnerable"*
 * during the intro and gameplay damage resolution is suspended (`R-14.3`).
 */
export function isInvulnerable(state: BossState): boolean {
  return state === "DORMANT" || state === "INTRO" || state === "PHASE_TRANSITION";
}

/**
 * Whether the boss is a legal targeting candidate (`06` §9.2's `DORMANT` row:
 * *"boss absent from targeting"*). A dormant boss is not yet in the encounter, so
 * neither the player's abilities nor the AI may select it.
 */
export function isTargetable(state: BossState): boolean {
  return state === "INTRO" || state === "ACTIVE" || state === "PHASE_TRANSITION";
}

/**
 * `R-12.9`'s intro duration in ticks, honouring `R-4.6`'s `reduceMotion`
 * halving. The halving is the **one** place an accessibility flag reaches the
 * sim (`R-14.11`), and it is applied here rather than at the call site so there is
 * exactly one implementation of it.
 */
export function introTicksFor(reduceMotion: boolean): number {
  const full = secondsToTicks(BOSS_INTRO_S);
  return reduceMotion ? Math.floor(full / 2) : full;
}

/** `R-12.5`'s `PHASE_TRANSITION` duration, in ticks. */
export const BOSS_TRANSITION_TICKS = secondsToTicks(BOSS_TRANSITION_S);

/**
 * Construct a boss's initial FSM state: `DORMANT`, phase 1, at full HP
 * (`R-12.2`, `R-12.3`). The boss exists before the encounter trigger fires, which
 * is exactly what `DORMANT` names.
 */
export function createBossFsmState(def: BossDef, maxHealth: number): BossFsmState {
  const first = phaseAt(def, 1);
  const moveCount = first === undefined ? 0 : first.moves.length;
  const cooldowns: number[] = [];
  for (let i = 0; i < moveCount; i += 1) cooldowns.push(0);
  return {
    state: "DORMANT",
    phaseIndex: 1,
    health: maxHealth,
    maxHealth,
    stateTicksLeft: 0,
    deathTicksLeft: 0,
    enraged: false,
    movePhase: "none",
    moveTicksLeft: 0,
    moveTicksTotal: 0,
    currentMoveId: null,
    moveCooldowns: cooldowns,
    selectedMoves: [],
    telegraphEmitted: false,
    steerSide: 0,
    steerTicksLeft: 0,
  };
}

/** The tick-counted duration of a move phase, before enrage (`R-12.6`, `R-12.4`). */
export interface MoveWindows {
  /** Wind-up ticks, already floored at `BOSS_MIN_WINDUP_S` after enrage. */
  readonly windupTicks: number;
  /** Active ticks. */
  readonly activeTicks: number;
  /** Recovery ticks, scaled by the phase's `recoveryMult` (`R-12.4`). */
  readonly recoveryTicks: number;
}

/**
 * `R-12.6` / `R-12.4` / `R-12.7` — the tick windows of one move in one phase,
 * under the current enrage flag.
 *
 * Three rules compose here and the order matters:
 * 1. `R-12.6`: the wind-up is the move's own (a heavy move authors
 *    `BOSS_HEAVY_WINDUP_S`).
 * 2. `R-12.4`: recovery is multiplied by the phase's `recoveryMult`.
 * 3. `R-12.7`: once enraged, telegraph wind-ups are multiplied by
 *    `ENRAGE_WINDUP_MULT` **and floored at `BOSS_MIN_WINDUP_S`** — a floor, not a
 *    cap, so enrage can only shorten a wind-up down to the floor and never below.
 *
 * All arithmetic is integer tick counts, so two runs of the same seed produce
 * identical windows (`R-16.4`).
 */
export function moveWindows(
  phase: BossPhaseDef,
  move: { readonly windupS: number; readonly activeS: number; readonly recoveryS: number },
  enraged: boolean,
): MoveWindows {
  const baseWindup = secondsToTicks(move.windupS);
  const floorTicks = secondsToTicks(BOSS_MIN_WINDUP_S);

  let windupTicks = baseWindup;
  if (enraged) {
    windupTicks = Math.round(baseWindup * ENRAGE_WINDUP_MULT);
    if (windupTicks < floorTicks) windupTicks = floorTicks;
  }
  // The floor binds unconditionally: R-12.7 states the wind-up is *"still >=
  // BOSS_MIN_WINDUP_S"*, so content may not author below it either.
  if (windupTicks < floorTicks) windupTicks = floorTicks;

  const activeTicks = secondsToTicks(move.activeS);
  const recoveryTicks = Math.round(secondsToTicks(move.recoveryS) * phase.recoveryMult);

  return { windupTicks, activeTicks, recoveryTicks };
}

/**
 * `R-12.7` — the enrage speed multiplier in effect. Enrage is monotonic and
 * permanent, so this is `ENRAGE_SPEED_MULT` once the flag is set and `1` before.
 */
export function enrageSpeedMult(enraged: boolean): number {
  return enraged ? ENRAGE_SPEED_MULT : 1;
}

/**
 * `R-12.7` — the attack-interval multiplier in effect. `< 1` means faster.
 */
export function enrageIntervalMult(enraged: boolean): number {
  return enraged ? ENRAGE_INTERVAL_MULT : 1;
}

/**
 * `R-12.3` — advance the phase index by **at most one**, or not at all.
 *
 * This is the whole of the "never more than one transition per tick" rule. The
 * target may be two phases ahead (HP dropped past both thresholds in one tick,
 * e.g. a single large hit); the FSM still moves exactly one step, so the next
 * tick can transition again. Passing the *target* rather than the *delta* is
 * deliberate — a delta-based implementation is the natural way to write this and
 * is exactly the bug the rule forbids.
 */
export function advancePhaseAtMostOne(current: number, target: number): number {
  if (target <= current) return current;
  const next = current + 1;
  return next > BOSS_PHASE_COUNT ? BOSS_PHASE_COUNT : next;
}

/** The observable outcome of one `stepBoss` call, for the caller and the tests. */
export interface BossStepResult {
  /** The state before the step. */
  readonly fromState: BossState;
  /** The state after the step. */
  readonly toState: BossState;
  /** Whether a phase transition began on this tick (`R-12.3`, `R-12.5`). */
  readonly transitioned: boolean;
  /** The new phase index (equal to the old one when no transition occurred). */
  readonly newPhaseIndex: number;
  /** Whether this tick set the enrage flag (`R-12.7`). */
  readonly enragedNow: boolean;
  /** Whether the boss's despawn sequence completed on this tick (`R-7.6`). */
  readonly despawnNow: boolean;
}

/**
 * Advance a boss's FSM by `dtTicks` ticks (`06` §9.2, `R-12.2`).
 *
 * **Pure.** It mutates only the `state` it is handed (that is the step-testable
 * contract) and reads only `world`; it allocates nothing, touches no module
 * global, and reads no clock. Two calls with the same `(state, world, dtTicks)`
 * produce the same `BossStepResult` and the same resulting state.
 *
 * The step runs `06` §9.2's table in order:
 *
 * 1. **`DORMANT`** — *"nothing (invulnerable) … boss absent from targeting"*; exit
 *    is the encounter trigger → `INTRO`.
 * 2. **`INTRO`** — *"camera framing (R-4.6); session = `BOSS_INTRO`"*; exit is
 *    `BOSS_INTRO_S` elapsed → `ACTIVE`. The duration obeys `R-4.6`'s
 *    `reduceMotion` halving.
 * 3. **`ACTIVE`** — *"phase attack script + arena mechanics"*; exit is a
 *    threshold crossing → `PHASE_TRANSITION`, or HP ≤ 0 → `DEAD`.
 * 4. **`PHASE_TRANSITION`** — *"`onEnter` effects …; invulnerable"*; exit is
 *    `BOSS_TRANSITION_S` elapsed → `ACTIVE` on the next phase.
 * 5. **`DEAD`** — *"`DEATH_DURATION_S` death sequence (R-7.6), then despawn"*.
 *
 * `moveTicksLeft`/`movePhase` are advanced here **only** as tick counters; the
 * move *selection* is `boss-move-scheduler`'s job, because `R-12.4`'s
 * `attackSpeedMult` and the cooldown table are scheduling concerns, not FSM ones.
 * Keeping the two apart is what lets each be tested alone.
 */
export function stepBoss(
  state: BossFsmState,
  world: BossWorldView,
  dtTicks: number,
): BossStepResult {
  const fromState = state.state;
  let transitioned = false;
  let enragedNow = false;
  let despawnNow = false;

  // Tick-counted windows drain first, so a window that expires this tick is
  // observed as expired with no clock involved (R-16.3).
  if (dtTicks > 0) {
    if (state.stateTicksLeft > 0) state.stateTicksLeft -= dtTicks;
    if (state.stateTicksLeft < 0) state.stateTicksLeft = 0;
    if (state.deathTicksLeft > 0) state.deathTicksLeft -= dtTicks;
    if (state.deathTicksLeft < 0) state.deathTicksLeft = 0;
    if (state.moveTicksLeft > 0) state.moveTicksLeft -= dtTicks;
    if (state.moveTicksLeft < 0) state.moveTicksLeft = 0;
    // Per-move cooldowns drain only inside ACTIVE (R-12.5: a transition clears
    // the queue, so a cooldown may not advance while the boss cannot act).
    if (state.state === "ACTIVE") {
      const next: number[] = [];
      for (let i = 0; i < state.moveCooldowns.length; i += 1) {
        const left = state.moveCooldowns[i]! - dtTicks;
        next.push(left > 0 ? left : 0);
      }
      state.moveCooldowns = next;
    }
  }

  switch (state.state) {
    case "DORMANT": {
      // 06 §9.2: entry is "boss entity exists, trigger not fired"; exit is the
      // region gate trigger (R-13.6).
      if (world.triggerFired) {
        state.state = "INTRO";
        state.stateTicksLeft = introTicksFor(world.reduceMotion);
      }
      break;
    }

    case "INTRO": {
      // R-12.9: the intro runs for BOSS_INTRO_S, then the encounter is ACTIVE.
      if (state.stateTicksLeft === 0) {
        state.state = "ACTIVE";
        state.stateTicksLeft = 0;
      }
      break;
    }

    case "ACTIVE": {
      // R-12.2/R-12.3: HP <= 0 enters DEAD. The death clock is R-7.6's
      // DEATH_DURATION_S, started here as a tick count.
      if (state.health <= 0) {
        state.state = "DEAD";
        // R-7.6's DEATH_DURATION_S, read from its owner (`sim/combat/health`)
        // rather than re-derived here — one declaration site per rule
        // (`AGENTS.md` §1).
        state.deathTicksLeft = DEATH_DURATION_TICKS;
        state.movePhase = "none";
        state.moveTicksLeft = 0;
        state.currentMoveId = null;
        break;
      }

      // R-12.7: in Survival, surviving the enrage clock raises the same flag phase 3 does.
      if (
        !state.enraged &&
        world.survivalElapsedS !== undefined &&
        world.survivalElapsedS >= SURVIVAL_BOSS_ENRAGE_AFTER_S
      ) {
        state.enraged = true;
        enragedNow = true;
      }

      // R-12.3: thresholds are checked after each damage application, and at
      // most one transition may occur per tick. `targetPhaseIndex` may be two
      // ahead; `advancePhaseAtMostOne` clamps it to one step.
      const target = targetPhaseIndex(state.health, state.maxHealth);
      const next = advancePhaseAtMostOne(state.phaseIndex, target);
      if (next !== state.phaseIndex) {
        state.phaseIndex = next;
        state.state = "PHASE_TRANSITION";
        state.stateTicksLeft = BOSS_TRANSITION_TICKS;
        transitioned = true;

        // R-12.5: "clears its pending attack queue" — the pending queue is
        // cleared on transition, which is the requirement `06` §10.2 step 4
        // restates for the scheduler.
        state.movePhase = "none";
        state.moveTicksLeft = 0;
        state.moveTicksTotal = 0;
        state.currentMoveId = null;
        state.telegraphEmitted = false;

        // R-12.7: entering phase 3 triggers enrage — a flag, never a state.
        if (next >= BOSS_PHASE_COUNT && !state.enraged) {
          state.enraged = true;
          enragedNow = true;
        }
      }
      break;
    }

    case "PHASE_TRANSITION": {
      // R-12.5: the boss cannot die here — it is invulnerable. A boss whose HP
      // reached <= 0 during the transition stays in it and resolves on exit.
      if (state.stateTicksLeft === 0) {
        state.state = "ACTIVE";
        state.stateTicksLeft = 0;
        // The death check is deferred to the ACTIVE branch on the next tick, so
        // no state can skip PHASE_TRANSITION's protection (R-12.5).
      }
      break;
    }

    case "DEAD": {
      // R-7.6 / 06 §9.8: run DEATH_DURATION_S, then despawn.
      if (state.deathTicksLeft === 0) {
        despawnNow = true;
      }
      break;
    }
  }

  return {
    fromState,
    toState: state.state,
    transitioned,
    newPhaseIndex: state.phaseIndex,
    enragedNow,
    despawnNow,
  };
}
