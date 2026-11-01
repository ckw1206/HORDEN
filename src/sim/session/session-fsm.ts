/**
 * `sim/session/session-fsm` — the run session finite-state machine
 * (`01` R-1.14, `10` §3.2's `sim/session/session-fsm` row, §3.3 resolution C2:
 * the canonical path is this file and **`sim/run` never exists**).
 *
 * R-1.14 is a *closed* table: seven states, and for each state an exhaustive
 * list of legal exits. **Transitions are the only way state changes.** This
 * module exists so that sentence is executable rather than aspirational — the
 * table below is the single declaration site, and every state change in the run
 * goes through {@link SessionFsm.transition}, which refuses anything the table
 * does not list.
 *
 * ## The phase union is imported, never redeclared
 *
 * `SessionPhase` is owned by `core/content-enums` (L0) and is re-exported here
 * for convenience. **This file must never declare a second union.** A second
 * copy is the exact defect class this milestone has hit four times: the two
 * copies drift, and the drift is invisible because both compile. Measured
 * call sites that already import the owner's declaration:
 * `core/contracts/index.ts:18`, `core/events/index.ts:20`,
 * `sim/systems/system-def.ts:23`, `sim/bootstrap.ts:35`.
 *
 * ## Which state the run starts in, and why `BOOTSTRAP` is not "later"
 *
 * R-1.14's `BOOTSTRAP` row says "load content, build world, place player" with
 * the exit "→ `RUN_ACTIVE` on first tick". The measured tree starts a world in
 * `RUN_ACTIVE` directly (`sim/bootstrap.ts:352`, `INITIAL_PHASE`), because the
 * *bootstrap* work happens in `bootstrapSim`, outside the tick loop — by the
 * time a `World` exists there is nothing left to bootstrap. So the session's
 * start phase is supplied by its owner rather than assumed here: a fresh world
 * is born `RUN_ACTIVE`, and `BOOTSTRAP` is the state a **new run** re-enters
 * from `RUN_RESULTS` (R-1.14's `RUN_RESULTS → BOOTSTRAP` exit). Taking the
 * start phase as a parameter is what lets both be true without this module
 * guessing, and it is the smallest reversible option (`AGENTS.md` §8).
 *
 * ## What this module does NOT own
 *
 * - **The `R-14.3` tick matrix.** Which *systems* run in which phase is a
 *   property of each `SystemDef`'s `phaseMask`, gated by the scheduler. This
 *   module **drives the phase** those masks are evaluated against; it does not
 *   restate the matrix, and it holds no system id (`10` §7.12: `sim/session/
 *   session-fsm.ts` "runs *whatever is registered*, by phase mask").
 * - **The registered systems.** Transitioning does not call any system. The
 *   transition's work — opening a level-up overlay, tearing down a region — is
 *   the owning subsystem's, reached through its own module (`sim/progression/
 *   level-up` for `LEVEL_UP`, `sim/stage` for `REGION_TRANSITION`).
 * - **The tick loop.** `sim/step` advances the tick counter and the registered
 *   systems. This module supplies the phase and the `R-1.15` timer predicate;
 *   it is a pure state machine plus a predicate, with no loop of its own.
 *
 * ## Determinism (`AGENTS.md` §4)
 *
 * No unseeded randomness, no wall-clock read, no timer, no iteration-order
 * dependence. (The banned identifiers are deliberately not spelled out here:
 * `tests/architecture/layers.test.ts`'s IR-9 check is a **text** scan over
 * `src/sim/**` for those token names, so quoting one in a comment trips the
 * gate exactly as a real call would — measured, this comment did, and the
 * prose was corrected rather than the test.) The transition table is a `Map`
 * keyed by state with a `Set` of targets, so a lookup is by key rather than by
 * object-key enumeration; every set is frozen; and the only arithmetic is
 * integer tick counts and the `1/60` step of `R-1.15`. Nothing here reads
 * ambient state, so the same call sequence produces the same state in every
 * run (R-14.8).
 */

import { SimInvariantError } from "@/core/errors";
import { TICKS_PER_SECOND } from "@/core/time";

/**
 * The run session's seven states (`R-1.14`). **Re-exported from its owner,
 * `core/content-enums`, and never redeclared** (`AGENTS.md` §1: a shared
 * artifact has exactly one owner; consumers conform).
 */
export type { SessionPhase } from "@/core/content-enums";

import type { SessionPhase } from "@/core/content-enums";

/**
 * `R-1.14`'s legal-transition table, transcribed row for row. This is the
 * single declaration site for "what may follow what"; every other question
 * about a transition resolves through {@link LEGAL_TRANSITIONS}.
 *
 * Read it against the rulebook's own table (`01-core-rules.md` lines 64–70):
 *
 * | From | Legal exits (R-1.14) |
 * |---|---|
 * | `BOOTSTRAP` | `RUN_ACTIVE` |
 * | `RUN_ACTIVE` | `LEVEL_UP`, `PAUSED`, `BOSS_INTRO`, `REGION_TRANSITION`, `RUN_RESULTS` |
 * | `LEVEL_UP` | `RUN_ACTIVE` |
 * | `PAUSED` | `RUN_ACTIVE`, `RUN_RESULTS` |
 * | `BOSS_INTRO` | `RUN_ACTIVE` |
 * | `REGION_TRANSITION` | `RUN_ACTIVE`, `RUN_RESULTS` |
 * | `RUN_RESULTS` | `BOOTSTRAP` |
 *
 * `Map`/`Set` are used deliberately: a lookup is keyed, not enumerated, so no
 * result depends on plain-object key order (`AGENTS.md` §4).
 */
export const LEGAL_TRANSITIONS: ReadonlyMap<SessionPhase, ReadonlySet<SessionPhase>> = new Map<
  SessionPhase,
  ReadonlySet<SessionPhase>
>([
  ["BOOTSTRAP", new Set<SessionPhase>(["RUN_ACTIVE"])],
  [
    "RUN_ACTIVE",
    new Set<SessionPhase>(["LEVEL_UP", "PAUSED", "BOSS_INTRO", "REGION_TRANSITION", "RUN_RESULTS"]),
  ],
  ["LEVEL_UP", new Set<SessionPhase>(["RUN_ACTIVE"])],
  ["PAUSED", new Set<SessionPhase>(["RUN_ACTIVE", "RUN_RESULTS"])],
  ["BOSS_INTRO", new Set<SessionPhase>(["RUN_ACTIVE"])],
  ["REGION_TRANSITION", new Set<SessionPhase>(["RUN_ACTIVE", "RUN_RESULTS"])],
  ["RUN_RESULTS", new Set<SessionPhase>(["BOOTSTRAP"])],
]);

/**
 * Every `SessionPhase`, in `R-1.14`'s declaration order (`core/content-enums`
 * lines 44–51). Exported as data so a consumer can enumerate the state space —
 * the cross-product tests do, and so does any future exhaustive check. The
 * order is the owner's; this array is a listing of it, not a second definition.
 */
export const SESSION_PHASES: readonly SessionPhase[] = Object.freeze([
  "BOOTSTRAP",
  "RUN_ACTIVE",
  "LEVEL_UP",
  "PAUSED",
  "BOSS_INTRO",
  "REGION_TRANSITION",
  "RUN_RESULTS",
]);

/**
 * `R-1.15` — the phases in which `runTimeS` accumulates: `RUN_ACTIVE` and
 * `BOSS_INTRO`, and no others.
 *
 * This is the FSM's own statement of the rule. It is deliberately **not** a
 * re-export of `sim/systems/system-def`'s `runTimerAdvances`, for the layer
 * reason that module's own header gives: `system-def` is a `sim/systems` leaf
 * that `sim/session` is not listed to import (`10` §3.2), and `sim/systems`
 * depends on `sim/session`, not the reverse. The two are kept honest by test
 * rather than by import — `tests/unit/session/session-fsm.test.ts` asserts this
 * set and `runTimerAdvances` agree on all seven phases, so the duplication
 * cannot drift silently. Where the two ever disagree, `sim/systems/system-def`
 * is the owner and this one conforms.
 */
export const RUN_TIME_ADVANCING_PHASES: ReadonlySet<SessionPhase> = new Set<SessionPhase>([
  "RUN_ACTIVE",
  "BOSS_INTRO",
]);

/**
 * `R-1.16` — `MIN_RUN_TICKS = 60`: a run may not enter `RUN_RESULTS` before this
 * many ticks have elapsed, and never during `BOOTSTRAP`.
 *
 * Declared here rather than restated at the call site because the rulebook owns
 * the number and names no module path (`AGENTS.md` §1). Its eventual home is
 * `content/balance`, which does not exist yet — the same standing concern
 * `sim/progression/constants` records for the `R-9.x` numbers.
 */
export const MIN_RUN_TICKS = 60;

/** The seconds-per-tick step `runTimeS` advances by (`R-1.1`, `R-1.15`). */
const SECONDS_PER_TICK = 1 / TICKS_PER_SECOND;

/**
 * Whether `runTimeS` advances in `phase` (`R-1.15`). The one predicate the
 * timer and the ability-cooldown gate share.
 */
export function runTimeAdvances(phase: SessionPhase): boolean {
  return RUN_TIME_ADVANCING_PHASES.has(phase);
}

/** Whether `from → to` is an edge of `R-1.14`'s table. */
export function isLegalTransition(from: SessionPhase, to: SessionPhase): boolean {
  return LEGAL_TRANSITIONS.get(from)?.has(to) ?? false;
}

/**
 * Every legal exit from `from`, as a fresh array in {@link SESSION_PHASES}
 * order. Returned as an array so a caller cannot mutate the table through the
 * result; the order is the declared phase order, never map insertion order, so
 * a caller that prints it gets a stable sequence.
 */
export function legalExits(from: SessionPhase): SessionPhase[] {
  const exits = LEGAL_TRANSITIONS.get(from);
  if (exits === undefined) return [];
  return SESSION_PHASES.filter((phase) => exits.has(phase));
}

/**
 * The error an illegal transition raises. R-1.14 says transitions are the only
 * way state changes; reaching one the table does not list is a defect in the
 * caller or in the rulebook, not bad content, so it carries `SimInvariantError`
 * (`core/errors`) and names both states and both rule IDs.
 *
 * **Named rule IDs, not a bare throw** (`AGENTS.md` §4: a failure names the
 * rule it violates). The message carries the from-state, the to-state and the
 * legal exit set, so a reader diagnoses it without diffing the table by eye.
 */
export function illegalTransitionError(from: SessionPhase, to: SessionPhase): SimInvariantError {
  const exits = legalExits(from);
  const listed = exits.length > 0 ? exits.join(", ") : "(none)";
  return new SimInvariantError(
    `SessionFsm: illegal transition ${from} -> ${to} — R-1.14 lists the legal exits from ` +
      `${from} as: ${listed}. Transitions are the only way session state changes (R-1.14).`,
  );
}

/**
 * Why a transition was refused, or `null` when it is legal. Split out from the
 * throw so a caller (and the tests, and a future UI) can ask the question
 * without catching an exception — a check that can only be exercised by
 * throwing is a check that tends to go untested in one direction.
 */
export interface TransitionRefusal {
  /** The `R-1.14` rule ID the refusal cites. */
  readonly ruleId: "R-1.14" | "R-1.16";
  /** A one-line reason, already naming both states. */
  readonly reason: string;
}

/**
 * The guard's decision for `from → to`, or `null` when the transition is legal.
 *
 * Two rules can refuse a transition and both are checked here, in rulebook
 * order:
 *
 * 1. **`R-1.14`** — the edge is not in the table. This is the general case and
 *    the one the cross-product test enumerates.
 * 2. **`R-1.16`** — the edge *is* in the table but the run is too young. A
 *    death during the first `MIN_RUN_TICKS` (or during `BOOTSTRAP`, which has no
 *    tick at all) must not end the run; the death is "still processed normally
 *    on the following tick", i.e. it resolves once the guard has expired rather
 *    than being dropped. This is why the guard is a *predicate over the
 *    transition* rather than a rule that deletes the request: `RUN_ACTIVE` does
 *    not even list `RUN_RESULTS` as legal before the window closes.
 *
 * `tick` is the caller's current tick (`world.tick`). The check is
 * `tick >= MIN_RUN_TICKS`, so the 60th tick onward may end the run and tick 59
 * may not — "before `MIN_RUN_TICKS = 60` ticks have elapsed" is exactly
 * `tick < 60`.
 */
export function refuseTransition(
  from: SessionPhase,
  to: SessionPhase,
  tick: number,
): TransitionRefusal | null {
  if (!isLegalTransition(from, to)) {
    return {
      ruleId: "R-1.14",
      reason: `illegal transition ${from} -> ${to}`,
    };
  }
  if (to === "RUN_RESULTS" && tick < MIN_RUN_TICKS) {
    return {
      ruleId: "R-1.16",
      reason:
        `run may not enter RUN_RESULTS at tick ${tick}: ` +
        `MIN_RUN_TICKS = ${MIN_RUN_TICKS} ticks must have elapsed first (R-1.16)`,
    };
  }
  return null;
}

/**
 * `R-1.15` — the run timer. `runTimeS` accumulates **only** in `RUN_ACTIVE` and
 * `BOSS_INTRO`; it is the time basis for every spawn-scaling read (`R-11.5`)
 * and for survival score.
 *
 * The timer is its own small class rather than a field on the FSM because the
 * rule is about *time*, not about the state graph, and a caller that holds a
 * `RunTimer` cannot advance it outside a phase check — the gate is inside
 * `tick`, not at the call site. That is the shape that stops a second,
 * ungated copy appearing at a use site.
 */
export class RunTimer {
  /** Elapsed gameplay seconds (R-1.15). Integer tick count × `1/60`. */
  private elapsedSeconds = 0;
  /** Whole ticks actually accumulated — the exact integer basis, never re-derived. */
  private elapsedTicks = 0;

  /** Seconds accumulated so far (R-1.15). */
  get runTimeS(): number {
    return this.elapsedSeconds;
  }

  /** Whole ticks accumulated so far — the drift-free basis `runTimeS` is built from. */
  get ticks(): number {
    return this.elapsedTicks;
  }

  /**
   * Advance by one 1/60 s tick **if `phase` is a live phase** (R-1.15), and do
   * nothing otherwise. Returns whether it advanced, so a caller (or a test) can
   * observe the gate without reading the timer twice.
   *
   * The accumulation is `ticks × 1/60` recomputed from an integer, not
   * `runTimeS += 1/60` repeatedly: repeated float addition drifts, and R-16.5
   * folds `runTimeS` into the replay hash, so a drift accumulation would make
   * two same-seed runs disagree. Integer ticks in, one multiply out — exact for
   * every tick count representable in the window a run occupies.
   */
  tick(phase: SessionPhase): boolean {
    if (!runTimeAdvances(phase)) return false;
    this.elapsedTicks += 1;
    this.elapsedSeconds = this.elapsedTicks * SECONDS_PER_TICK;
    return true;
  }

  /** Reset to zero — a new run's `runTimeS` starts at 0 (R-1.2). */
  reset(): void {
    this.elapsedTicks = 0;
    this.elapsedSeconds = 0;
  }
}

/**
 * The run session FSM (`R-1.14`). Holds the current phase and is the **only**
 * thing that changes it: {@link transition} refuses any edge the table does not
 * list, so "transitions are the only way state changes" is enforced rather than
 * documented.
 *
 * It is deliberately a small object with no reference to `World` or `Sim`. The
 * session phase is *stored* on the world (`02` §2.2's `run` row, because R-16.5
 * hashes it), so the world's `run.phase` is the live value and this FSM is the
 * thing that writes it. Construct one per run over an accessor pair — see
 * {@link createWorldSessionFsm} for the world-backed form — so there is exactly
 * one writer and no second copy of the phase to drift.
 */
export class SessionFsm {
  private currentPhase: SessionPhase;

  constructor(startPhase: SessionPhase) {
    this.currentPhase = startPhase;
  }

  /** The live session phase (R-1.14). */
  get phase(): SessionPhase {
    return this.currentPhase;
  }

  /** Whether `to` is a legal exit from the current phase (R-1.14), ignoring R-1.16. */
  canTransitionTo(to: SessionPhase): boolean {
    return isLegalTransition(this.currentPhase, to);
  }

  /** Every legal exit from the current phase, in declared phase order (R-1.14). */
  exits(): SessionPhase[] {
    return legalExits(this.currentPhase);
  }

  /**
   * Apply `to` if `R-1.14`/`R-1.16` allow it; otherwise **throw**, naming both
   * states and the rule. Returns the state transitioned *from*, so a caller can
   * emit `SessionPhaseChanged { from, to }` (`02` §8.2) without reading the
   * phase twice.
   *
   * This is the rejecting direction an illegal transition is supposed to take
   * (`AGENTS.md` §6): the alternative — silently ignoring it — is how an FSM
   * ends up in a state its own table says is unreachable, with no evidence that
   * anything went wrong.
   */
  transition(to: SessionPhase, tick: number): SessionPhase {
    const refusal = refuseTransition(this.currentPhase, to, tick);
    if (refusal !== null) {
      if (refusal.ruleId === "R-1.16") {
        throw new SimInvariantError(`SessionFsm: ${refusal.reason}`);
      }
      throw illegalTransitionError(this.currentPhase, to);
    }
    const from = this.currentPhase;
    this.currentPhase = to;
    return from;
  }

  /**
   * Transition without throwing: returns the refusal, or `null` on success.
   * Provided so a caller that must *decide* — a UI asking "may I pause?" —
   * does not have to use exceptions for control flow. It shares
   * {@link transition}'s guard exactly, so the two cannot disagree; the
   * tests assert they agree on the whole cross-product.
   */
  tryTransition(to: SessionPhase, tick: number): TransitionRefusal | null {
    const refusal = refuseTransition(this.currentPhase, to, tick);
    if (refusal !== null) return refusal;
    this.currentPhase = to;
    return null;
  }
}

/**
 * The `World`-backed seam: the accessors `SessionFsm` writes through so the
 * FSM's phase and `world.run.phase` (`02` §2.2's `run` row) are the same value
 * rather than two copies.
 *
 * Injected as a pair of functions rather than taken as a `World`, so this module
 * needs no import of `sim/bootstrap` — `10` §3.2 does not list it, and the FSM
 * is testable against a bare object literal, which is what
 * `tests/unit/session/**` does.
 */
export interface SessionWorldAccess {
  /** Read the live phase (`world.run.phase`). */
  getPhase(): SessionPhase;
  /** Write the live phase (`world.run.phase`). */
  setPhase(phase: SessionPhase): void;
  /** The current tick (`world.tick`) — the `R-1.16` guard's input. */
  getTick(): number;
}

/**
 * The world-backed arrow of the FSM: the `SessionFsm` the run actually drives,
 * plus the one operation that writes through to the world.
 *
 * **Why a wrapper object rather than a subclass or a `Proxy`.** `SessionFsm`
 * owns the table and the guard; this owns the *commit* — writing
 * `world.run.phase` and notifying the `SessionPhaseChanged` observer. Keeping
 * them in one small object means the write-through cannot be forgotten at a
 * call site: there is exactly one method here that changes the world, and it
 * delegates the legality question to the FSM rather than re-deriving it.
 *
 * The write-through happens **after** the FSM accepts, in that order, so a
 * refused transition mutates nothing — neither the FSM nor the world. A
 * `Proxy` was rejected: it conflates the phase value (`transition` returns the
 * from-state) with the refusal object (`tryTransition` returns a refusal or
 * `null`), so a generic interception has to guess which it is holding.
 */
export interface WorldSessionFsm {
  /** The FSM itself — the legal-transition table and the current phase. */
  readonly fsm: SessionFsm;
  /** The live phase, read from the FSM (and therefore from the world it commits to). */
  readonly phase: SessionPhase;
  /**
   * Transition, commit to the world and notify. Returns the from-state.
   * Throws (`SimInvariantError`) on an illegal edge or an `R-1.16` refusal,
   * exactly as {@link SessionFsm.transition} does.
   */
  transition(to: SessionPhase): SessionPhase;
  /**
   * Transition without throwing: commits and notifies on success and returns
   * `null`; returns the refusal and mutates nothing otherwise.
   */
  tryTransition(to: SessionPhase): TransitionRefusal | null;
}

/**
 * Bind a `SessionFsm` to a world-shaped accessor pair (see
 * {@link SessionWorldAccess}).
 *
 * The FSM is seeded from the world's current phase, so constructing one never
 * changes the world; it only takes over the writes. The tick the `R-1.16` guard
 * reads is taken from the accessor at call time, never cached — a cached tick
 * would go stale the moment the loop advanced it, and the guard would then be
 * decided against a tick the run is no longer on.
 *
 * `onPhaseChanged` is the `02` §8.2 `SessionPhaseChanged { from, to }` hook.
 * It is optional **and its absence is safe**: the phase is committed to the
 * world before the callback runs, so a missing observer loses a notification,
 * never state. (Contrast `sim/progression/level-up`'s required hooks — a
 * missing *rule* hook there was a silent no-op that stopped upgrades applying.)
 */
export function createWorldSessionFsm(
  access: SessionWorldAccess,
  onPhaseChanged?: (from: SessionPhase, to: SessionPhase) => void,
): WorldSessionFsm {
  const fsm = new SessionFsm(access.getPhase());

  const commit = (): void => {
    access.setPhase(fsm.phase);
  };

  return {
    fsm,
    get phase(): SessionPhase {
      return fsm.phase;
    },
    transition(to: SessionPhase): SessionPhase {
      const from = fsm.transition(to, access.getTick());
      commit();
      onPhaseChanged?.(from, to);
      return from;
    },
    tryTransition(to: SessionPhase): TransitionRefusal | null {
      const from = fsm.phase;
      const refusal = fsm.tryTransition(to, access.getTick());
      if (refusal !== null) return refusal;
      commit();
      onPhaseChanged?.(from, to);
      return null;
    },
  };
}
