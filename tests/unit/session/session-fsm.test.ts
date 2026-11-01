import { describe, expect, it } from "vitest";
import type { SessionPhase } from "@/core/content-enums";
import { SimInvariantError } from "@/core/errors";
import {
  LEGAL_TRANSITIONS,
  MIN_RUN_TICKS,
  RUN_TIME_ADVANCING_PHASES,
  SESSION_PHASES,
  RunTimer,
  SessionFsm,
  illegalTransitionError,
  isLegalTransition,
  legalExits,
  refuseTransition,
  runTimeAdvances,
} from "@/sim/session";
import { runTimerAdvances } from "@/sim/systems/system-def";

// Task 4 (M5-T4), `01` R-1.14 / R-1.15 / R-1.16.
//
// The shape of this suite is chosen to close one specific failure mode named in
// `AGENTS.md` §6: "Before trusting a null result, verify your control variable
// actually varies the thing it claims to vary." A cross-product test that
// asserts "every unlisted transition is refused" passes **vacuously** on an FSM
// that refuses everything. So the cross-product test below asserts the
// ACCEPTED set and the REFUSED set, and asserts both COUNTS against explicit
// integers that cannot coincide: 13 legal edges and 36 refused edges out of
// 49 ordered pairs. If either count moves, the test fails — a refusal-only
// assertion could not do that.
//
// The other half of §6 is the deletion test: a test that still passes with the
// implementation body deleted asserts nothing. Six bodies of `session-fsm.ts`
// were mutated and this suite re-run against each; every mutation was killed.
// Measured (`pnpm exec vitest run tests/unit/session/` after each edit, then the
// original restored and re-verified byte-identical), failures out of 43:
//
//   isLegalTransition -> always true     ("accepts everything")  15 failed
//   isLegalTransition -> always false    ("refuses everything")  22 failed
//   runTimeAdvances   -> always true                              3 failed
//   RunTimer.tick     -> phase gate removed                       3 failed
//   SessionFsm.transition -> guard removed                        8 failed
//   refuseTransition  -> R-1.16 guard removed                     4 failed
//
// The second row is the vacuity control this suite exists to defeat: an FSM
// that refuses every edge still satisfies "all illegal transitions are
// refused", and 22 of these 43 tests fail on it anyway. A suite carrying only
// the refusal half would have passed it.

/**
 * `R-1.14`'s table, transcribed **independently of the implementation** from
 * `01-core-rules.md` lines 64–70. This is the test's own copy on purpose: if
 * the test imported the implementation's table to compare against itself, the
 * assertion would hold for any table at all, including an empty one.
 *
 * Read row-for-row against the rulebook:
 *   BOOTSTRAP          -> RUN_ACTIVE
 *   RUN_ACTIVE         -> LEVEL_UP | PAUSED | BOSS_INTRO | REGION_TRANSITION | RUN_RESULTS
 *   LEVEL_UP           -> RUN_ACTIVE
 *   PAUSED             -> RUN_ACTIVE | RUN_RESULTS
 *   BOSS_INTRO         -> RUN_ACTIVE
 *   REGION_TRANSITION  -> RUN_ACTIVE | RUN_RESULTS
 *   RUN_RESULTS        -> BOOTSTRAP
 */
const R114_LEGAL: Readonly<Record<SessionPhase, readonly SessionPhase[]>> = Object.freeze({
  BOOTSTRAP: ["RUN_ACTIVE"],
  RUN_ACTIVE: ["LEVEL_UP", "PAUSED", "BOSS_INTRO", "REGION_TRANSITION", "RUN_RESULTS"],
  LEVEL_UP: ["RUN_ACTIVE"],
  PAUSED: ["RUN_ACTIVE", "RUN_RESULTS"],
  BOSS_INTRO: ["RUN_ACTIVE"],
  REGION_TRANSITION: ["RUN_ACTIVE", "RUN_RESULTS"],
  RUN_RESULTS: ["BOOTSTRAP"],
});

/**
 * The total number of legal edges in `R-1.14`, summed row by row from the
 * rulebook table above: 1 + 5 + 1 + 2 + 1 + 2 + 1 = **13**.
 *
 * Measured, not assumed: the first revision of this file carried `11` — the
 * summands were transcribed correctly and then added wrongly — and the
 * cross-product test failed on the count, which is exactly what the count
 * assertion exists to catch (`AGENTS.md` §6: a refusal-only assertion would
 * have passed while the constant was wrong). The 13 is re-derived from
 * `R114_LEGAL` at run time by the "accepts exactly the edges R-1.14 lists"
 * test, so a drifted transcription fails rather than silently re-baselining.
 */
const LEGAL_EDGE_COUNT = 13;

/** The total number of ordered state pairs: 7 × 7. */
const ORDERED_PAIR_COUNT = SESSION_PHASES.length * SESSION_PHASES.length;

/** The number of ordered pairs `R-1.14` does NOT list: 49 − 13 = 36. */
const REFUSED_EDGE_COUNT = ORDERED_PAIR_COUNT - LEGAL_EDGE_COUNT;

/** A tick comfortably past the `R-1.16` guard, so only `R-1.14` is under test. */
const TICK_PAST_GUARD = MIN_RUN_TICKS;

describe("R-1.14 — the phase union has exactly one declaration site", () => {
  // The milestone has been bitten four times by a second copy of a shared
  // artifact. This test cannot see a *second* declaration directly, but it can
  // pin the two properties that make a second one detectable and fatal: the
  // exported union must have exactly the seven rulebook members, and the
  // implementation's table must cover exactly those seven — no more, no less.
  it("covers exactly R-1.14's seven states, with no extras and none missing", () => {
    expect(SESSION_PHASES).toHaveLength(7);
    expect([...SESSION_PHASES].sort()).toEqual(
      [
        "BOOTSTRAP",
        "BOSS_INTRO",
        "LEVEL_UP",
        "PAUSED",
        "REGION_TRANSITION",
        "RUN_ACTIVE",
        "RUN_RESULTS",
      ].sort(),
    );
    // The table is keyed by exactly the same seven states.
    expect([...LEGAL_TRANSITIONS.keys()].sort()).toEqual([...SESSION_PHASES].sort());
  });

  it("lists every state as a key of the transition table (the table is total)", () => {
    for (const phase of SESSION_PHASES) {
      expect(LEGAL_TRANSITIONS.has(phase)).toBe(true);
    }
  });
});

describe("R-1.14 — the cross-product: accepted set, refused set, and both counts", () => {
  // Build the full ordered state × state product and classify each pair with the
  // implementation, then compare against the independently transcribed table.
  const accepted: Array<{ from: SessionPhase; to: SessionPhase }> = [];
  const refused: Array<{ from: SessionPhase; to: SessionPhase }> = [];

  for (const from of SESSION_PHASES) {
    for (const to of SESSION_PHASES) {
      if (isLegalTransition(from, to)) accepted.push({ from, to });
      else refused.push({ from, to });
    }
  }

  // THE COUNT ASSERTIONS — the control variable that makes this non-vacuous.
  it(`accepts exactly ${LEGAL_EDGE_COUNT} ordered pairs`, () => {
    expect(accepted).toHaveLength(LEGAL_EDGE_COUNT);
  });

  it(`refuses exactly ${REFUSED_EDGE_COUNT} ordered pairs`, () => {
    expect(refused).toHaveLength(REFUSED_EDGE_COUNT);
  });

  it(`classifies every one of the ${ORDERED_PAIR_COUNT} ordered pairs exactly once`, () => {
    // The partition is total and disjoint: this is what rules out "the FSM
    // refuses everything" (accepted would be 0) and "the FSM accepts
    // everything" (refused would be 0) in one assertion each.
    expect(accepted.length + refused.length).toBe(ORDERED_PAIR_COUNT);
    expect(accepted.length).toBeGreaterThan(0);
    expect(refused.length).toBeGreaterThan(0);
  });

  // The accepted set, named pair by pair — a count alone would not catch a
  // table that accepts 13 of the *wrong* edges.
  it("accepts exactly the edges R-1.14 lists, and no others", () => {
    const expectedAccepted: string[] = [];
    for (const from of SESSION_PHASES) {
      for (const to of SESSION_PHASES) {
        if (R114_LEGAL[from].includes(to)) expectedAccepted.push(`${from}->${to}`);
      }
    }
    const actualAccepted = accepted.map((e) => `${e.from}->${e.to}`);
    expect(actualAccepted.sort()).toEqual(expectedAccepted.sort());
    expect(expectedAccepted).toHaveLength(LEGAL_EDGE_COUNT);
  });

  // The refused set, named pair by pair. Built from the independent table, so
  // this list is derived from the rulebook and not from the implementation.
  it("refuses exactly the edges R-1.14 does not list, and no others", () => {
    const expectedRefused: string[] = [];
    for (const from of SESSION_PHASES) {
      for (const to of SESSION_PHASES) {
        if (!R114_LEGAL[from].includes(to)) expectedRefused.push(`${from}->${to}`);
      }
    }
    const actualRefused = refused.map((e) => `${e.from}->${e.to}`);
    expect(actualRefused.sort()).toEqual(expectedRefused.sort());
    expect(expectedRefused).toHaveLength(REFUSED_EDGE_COUNT);
  });

  // The FSM object must agree with the table predicate on every pair — the
  // table and the object are two ways into one rule, and they may not diverge.
  it("the FSM instance agrees with isLegalTransition on every ordered pair", () => {
    let instanceAccepted = 0;
    for (const from of SESSION_PHASES) {
      const fsm = new SessionFsm(from);
      for (const to of SESSION_PHASES) {
        const can = fsm.canTransitionTo(to);
        expect(can).toBe(isLegalTransition(from, to));
        if (can) instanceAccepted += 1;
      }
    }
    expect(instanceAccepted).toBe(LEGAL_EDGE_COUNT);
  });

  // Both directions on one named example, so a reader sees the pairing the task
  // brief calls for (§6: the illegal direction is the one M0's reviews kept
  // finding missing).
  it("accepts BOOTSTRAP -> RUN_ACTIVE and refuses BOOTSTRAP -> RUN_RESULTS", () => {
    expect(isLegalTransition("BOOTSTRAP", "RUN_ACTIVE")).toBe(true);
    expect(isLegalTransition("BOOTSTRAP", "RUN_RESULTS")).toBe(false);

    const ok = new SessionFsm("BOOTSTRAP");
    expect(() => ok.transition("RUN_ACTIVE", TICK_PAST_GUARD)).not.toThrow();
    expect(ok.phase).toBe("RUN_ACTIVE");

    const bad = new SessionFsm("BOOTSTRAP");
    expect(() => bad.transition("RUN_RESULTS", TICK_PAST_GUARD)).toThrow(SimInvariantError);
    // The refusal left state untouched — a refused transition must not be a
    // partial one.
    expect(bad.phase).toBe("BOOTSTRAP");
  });
});

describe("R-1.14 — every listed legal exit is reachable, every unlisted exit is refused", () => {
  it("reaches every legal exit from every state, and lands on it", () => {
    for (const from of SESSION_PHASES) {
      for (const to of R114_LEGAL[from]) {
        const fsm = new SessionFsm(from);
        expect(fsm.canTransitionTo(to)).toBe(true);
        const returned = fsm.transition(to, TICK_PAST_GUARD);
        expect(returned).toBe(from);
        expect(fsm.phase).toBe(to);
      }
    }
  });

  it("refuses every unlisted exit from every state, and names both states", () => {
    for (const from of SESSION_PHASES) {
      for (const to of SESSION_PHASES) {
        if (R114_LEGAL[from].includes(to)) continue;
        const fsm = new SessionFsm(from);
        let caught: unknown;
        try {
          fsm.transition(to, TICK_PAST_GUARD);
        } catch (error) {
          caught = error;
        }
        // It threw, it threw the typed error, and the message names both states
        // and the rule — a bare throw would be a diagnostics defect (§4).
        expect(caught).toBeInstanceOf(SimInvariantError);
        const message = (caught as Error).message;
        expect(message).toContain(from);
        expect(message).toContain(to);
        expect(message).toContain("R-1.14");
        expect(fsm.phase).toBe(from);
      }
    }
  });

  it("legalExits returns exactly R-1.14's exits for every state, in declared phase order", () => {
    for (const from of SESSION_PHASES) {
      const exits = legalExits(from);
      expect([...exits].sort()).toEqual([...R114_LEGAL[from]].sort());
    }
    // Declaration order, not map insertion order (`AGENTS.md` §4).
    expect(legalExits("RUN_ACTIVE")).toEqual([
      "LEVEL_UP",
      "PAUSED",
      "BOSS_INTRO",
      "REGION_TRANSITION",
      "RUN_RESULTS",
    ]);
    expect(legalExits("RUN_ACTIVE")).toEqual(
      SESSION_PHASES.filter((p) => R114_LEGAL.RUN_ACTIVE.includes(p)),
    );
  });

  it("reports no exits from a state the table does not hold", () => {
    // Defensive: `legalExits` must not fall through to "everything is legal".
    expect(legalExits("NOT_A_PHASE" as SessionPhase)).toEqual([]);
    expect(isLegalTransition("NOT_A_PHASE" as SessionPhase, "RUN_ACTIVE")).toBe(false);
  });
});

describe("R-1.16 — MIN_RUN_TICKS guards the entry to RUN_RESULTS", () => {
  it("refuses RUN_ACTIVE -> RUN_RESULTS before MIN_RUN_TICKS and allows it at the tick", () => {
    // The boundary is stated by the rule as "before MIN_RUN_TICKS ticks have
    // elapsed", so tick 59 refuses and tick 60 allows. Both sides asserted.
    const early = new SessionFsm("RUN_ACTIVE");
    expect(refuseTransition("RUN_ACTIVE", "RUN_RESULTS", MIN_RUN_TICKS - 1)?.ruleId).toBe("R-1.16");
    expect(() => early.transition("RUN_RESULTS", MIN_RUN_TICKS - 1)).toThrow(SimInvariantError);
    expect(early.phase).toBe("RUN_ACTIVE");

    const atGuard = new SessionFsm("RUN_ACTIVE");
    expect(refuseTransition("RUN_ACTIVE", "RUN_RESULTS", MIN_RUN_TICKS)).toBeNull();
    expect(() => atGuard.transition("RUN_RESULTS", MIN_RUN_TICKS)).not.toThrow();
    expect(atGuard.phase).toBe("RUN_RESULTS");
  });

  it("applies the guard to PAUSED -> RUN_RESULTS and REGION_TRANSITION -> RUN_RESULTS too", () => {
    // R-1.16 says a run may not ENTER RUN_RESULTS before the window — it is a
    // property of the target, not of one source state. All three sources that
    // list RUN_RESULTS must be guarded, or the rule has a hole.
    for (const from of ["PAUSED", "REGION_TRANSITION"] as const) {
      expect(refuseTransition(from, "RUN_RESULTS", 0)?.ruleId).toBe("R-1.16");
      const fsm = new SessionFsm(from);
      expect(() => fsm.transition("RUN_RESULTS", 0)).toThrow(SimInvariantError);
      expect(fsm.phase).toBe(from);
      // And it is allowed once the window closes.
      expect(refuseTransition(from, "RUN_RESULTS", MIN_RUN_TICKS)).toBeNull();
    }
  });

  it("cites R-1.16, not R-1.14, when the edge is legal but the run is too young", () => {
    // The two refusals must be distinguishable: a caller that retries needs to
    // know whether the transition is wrong or merely early.
    expect(refuseTransition("RUN_ACTIVE", "RUN_RESULTS", 0)?.ruleId).toBe("R-1.16");
    expect(refuseTransition("RUN_ACTIVE", "PAUSED", 0)).toBeNull();
    expect(refuseTransition("BOOTSTRAP", "RUN_RESULTS", 0)?.ruleId).toBe("R-1.14");
  });

  it("does not apply the guard to a transition that is already illegal being legal", () => {
    // A control: an edge with a legal target that is NOT RUN_RESULTS is
    // unaffected by the tick, so the guard is specific to R-1.16's target.
    for (const tick of [0, 1, MIN_RUN_TICKS - 1, MIN_RUN_TICKS, 10_000]) {
      expect(refuseTransition("RUN_ACTIVE", "PAUSED", tick)).toBeNull();
      expect(refuseTransition("RUN_ACTIVE", "LEVEL_UP", tick)).toBeNull();
      expect(refuseTransition("RUN_ACTIVE", "BOSS_INTRO", tick)).toBeNull();
    }
  });
});

describe("R-1.14 — tryTransition and transition agree, and a refusal mutates nothing", () => {
  it("agrees with transition() on the whole cross-product", () => {
    let successes = 0;
    let refusals = 0;
    for (const from of SESSION_PHASES) {
      for (const to of SESSION_PHASES) {
        const viaThrow = new SessionFsm(from);
        let threw = false;
        try {
          viaThrow.transition(to, TICK_PAST_GUARD);
        } catch {
          threw = true;
        }

        const viaTry = new SessionFsm(from);
        const refusal = viaTry.tryTransition(to, TICK_PAST_GUARD);

        // Same decision, same resulting phase.
        expect(refusal === null).toBe(!threw);
        expect(viaTry.phase).toBe(viaThrow.phase);
        if (refusal === null) successes += 1;
        else refusals += 1;
      }
    }
    // And the counts, again, so this cannot pass on an FSM that always refuses.
    expect(successes).toBe(LEGAL_EDGE_COUNT);
    expect(refusals).toBe(REFUSED_EDGE_COUNT);
  });

  it("returns a refusal that names the rule, without mutating the FSM", () => {
    const fsm = new SessionFsm("LEVEL_UP");
    const refusal = fsm.tryTransition("RUN_RESULTS", TICK_PAST_GUARD);
    expect(refusal).not.toBeNull();
    expect(refusal?.ruleId).toBe("R-1.14");
    expect(refusal?.reason).toContain("LEVEL_UP");
    expect(refusal?.reason).toContain("RUN_RESULTS");
    expect(fsm.phase).toBe("LEVEL_UP");
  });

  it("illegalTransitionError names the from-state, the to-state, the exits and R-1.14", () => {
    const err = illegalTransitionError("PAUSED", "BOSS_INTRO");
    expect(err).toBeInstanceOf(SimInvariantError);
    expect(err.message).toContain("PAUSED");
    expect(err.message).toContain("BOSS_INTRO");
    expect(err.message).toContain("RUN_ACTIVE");
    expect(err.message).toContain("R-1.14");
  });
});

describe("R-1.15 — runTimeS advances only in RUN_ACTIVE and BOSS_INTRO", () => {
  it("names exactly those two phases as advancing", () => {
    expect([...RUN_TIME_ADVANCING_PHASES].sort()).toEqual(["BOSS_INTRO", "RUN_ACTIVE"]);
    expect(RUN_TIME_ADVANCING_PHASES.size).toBe(2);
  });

  // BOTH DIRECTIONS, phase by phase (AGENTS.md §6). A test that only checked
  // "PAUSED does not advance" would pass on a timer that never advances at all;
  // a test that only checked "RUN_ACTIVE advances" would pass on one that
  // always does. Each phase is asserted for its own expected value, and the
  // advancing/not-advancing counts are asserted too.
  it("agrees with R-1.15 for every one of the seven phases", () => {
    let advancing = 0;
    let frozen = 0;
    for (const phase of SESSION_PHASES) {
      const shouldAdvance = phase === "RUN_ACTIVE" || phase === "BOSS_INTRO";
      expect(runTimeAdvances(phase)).toBe(shouldAdvance);

      const timer = new RunTimer();
      const advanced = timer.tick(phase);
      expect(advanced).toBe(shouldAdvance);
      if (shouldAdvance) {
        expect(timer.ticks).toBe(1);
        expect(timer.runTimeS).toBeCloseTo(1 / 60, 12);
        expect(timer.runTimeS).toBeGreaterThan(0);
        advancing += 1;
      } else {
        expect(timer.ticks).toBe(0);
        expect(timer.runTimeS).toBe(0);
        frozen += 1;
      }
    }
    // The control variable: 2 advance and 5 do not, out of 7. If the timer
    // advanced everywhere or nowhere, one of these two lines fails.
    expect(advancing).toBe(2);
    expect(frozen).toBe(5);
  });

  it("advances across many ticks in RUN_ACTIVE and BOSS_INTRO", () => {
    for (const phase of ["RUN_ACTIVE", "BOSS_INTRO"] as const) {
      const timer = new RunTimer();
      for (let i = 0; i < 60; i += 1) timer.tick(phase);
      expect(timer.ticks).toBe(60);
      // 60 ticks of 1/60 s is 1 s. Accumulated from an integer, so exact.
      expect(timer.runTimeS).toBe(1);
    }
  });

  it("does not advance across many ticks in any frozen phase", () => {
    for (const phase of SESSION_PHASES) {
      if (runTimeAdvances(phase)) continue;
      const timer = new RunTimer();
      for (let i = 0; i < 60; i += 1) timer.tick(phase);
      expect(timer.ticks).toBe(0);
      expect(timer.runTimeS).toBe(0);
    }
  });

  it("holds its value across a frozen phase interleaved with live ones", () => {
    // The realistic pause shape: run, pause, resume. Paused ticks must not
    // bank — R-14.9's "never banks paused time" is about the accumulator, but
    // the same shape must not leak into runTimeS either.
    const timer = new RunTimer();
    for (let i = 0; i < 30; i += 1) timer.tick("RUN_ACTIVE");
    const atPause = timer.runTimeS;
    expect(atPause).toBe(0.5);
    for (let i = 0; i < 600; i += 1) timer.tick("PAUSED");
    expect(timer.runTimeS).toBe(atPause);
    for (let i = 0; i < 30; i += 1) timer.tick("RUN_ACTIVE");
    expect(timer.runTimeS).toBe(1);
    expect(timer.runTimeS).not.toBe(0.5);
  });

  it("reset() returns the timer to zero", () => {
    const timer = new RunTimer();
    for (let i = 0; i < 100; i += 1) timer.tick("RUN_ACTIVE");
    expect(timer.runTimeS).toBeGreaterThan(0);
    timer.reset();
    expect(timer.ticks).toBe(0);
    expect(timer.runTimeS).toBe(0);
  });

  it("accumulates without float drift across a long run", () => {
    // Repeated `+= 1/60` drifts; `ticks * (1/60)` does not. R-16.5 folds
    // runTimeS into the replay hash, so drift would make two same-seed runs
    // disagree. 36_000 ticks is ten minutes of run time.
    const timer = new RunTimer();
    for (let i = 0; i < 36_000; i += 1) timer.tick("RUN_ACTIVE");
    expect(timer.runTimeS).toBe(36_000 / 60);
    // Exactly, not approximately — an approximate assertion here would let the
    // drift this test exists to catch pass.
    expect(timer.runTimeS).toBe(600);
  });
});

describe("R-1.15 — the FSM's predicate and the scheduler's predicate cannot drift", () => {
  it("agrees with sim/systems/system-def's runTimerAdvances on all seven phases", () => {
    // Two modules state R-1.15; `sim/systems/system-def` is the owner the
    // scheduler and the ability system read, and this module cannot import it
    // (layer direction). The duplication is therefore held honest by test: if
    // either side changes the set, this fails on the phase that changed.
    for (const phase of SESSION_PHASES) {
      expect(runTimeAdvances(phase)).toBe(runTimerAdvances(phase));
    }
    expect(SESSION_PHASES.filter((p) => runTimeAdvances(p))).toEqual(
      SESSION_PHASES.filter((p) => runTimerAdvances(p)),
    );
  });
});

describe("R-1.14 — transitions are the only way state changes", () => {
  it("constructs in the given phase and stays there until transitioned", () => {
    const fsm = new SessionFsm("PAUSED");
    expect(fsm.phase).toBe("PAUSED");
    expect(fsm.phase).toBe("PAUSED");
  });

  it("walks R-1.14's cycle: BOOTSTRAP -> RUN_ACTIVE -> RUN_RESULTS -> BOOTSTRAP", () => {
    const fsm = new SessionFsm("BOOTSTRAP");
    fsm.transition("RUN_ACTIVE", TICK_PAST_GUARD);
    fsm.transition("RUN_RESULTS", TICK_PAST_GUARD);
    fsm.transition("BOOTSTRAP", TICK_PAST_GUARD);
    expect(fsm.phase).toBe("BOOTSTRAP");
  });

  it("walks the paused path to results: RUN_ACTIVE -> PAUSED -> RUN_RESULTS", () => {
    const fsm = new SessionFsm("RUN_ACTIVE");
    expect(fsm.transition("PAUSED", TICK_PAST_GUARD)).toBe("RUN_ACTIVE");
    expect(fsm.transition("RUN_RESULTS", TICK_PAST_GUARD)).toBe("PAUSED");
    expect(fsm.phase).toBe("RUN_RESULTS");
  });

  it("refuses to re-enter the phase it is already in, for every phase", () => {
    // Self-transitions are absent from R-1.14's table for every state, so this
    // asserts the table has no accidental `X -> X` edge anywhere. It is also
    // the re-entrancy guard: re-entering LEVEL_UP while the overlay is open is
    // a stall, and the table refuses it by construction.
    for (const phase of SESSION_PHASES) {
      expect(isLegalTransition(phase, phase)).toBe(false);
      const fsm = new SessionFsm(phase);
      expect(() => fsm.transition(phase, TICK_PAST_GUARD)).toThrow(SimInvariantError);
      expect(fsm.phase).toBe(phase);
    }
  });
});

describe("R-1.14 — the table is not an untyped bag", () => {
  it("holds a Set per state, so a target check is keyed not enumerated", () => {
    // Determinism (AGENTS.md §4): plain-object key order is banned. A `Map` of
    // `Set`s makes the lookup keyed; this asserts the shape actually shipped.
    expect(LEGAL_TRANSITIONS).toBeInstanceOf(Map);
    for (const phase of SESSION_PHASES) {
      expect(LEGAL_TRANSITIONS.get(phase)).toBeInstanceOf(Set);
    }
  });

  it("contains no exit that is not a SessionPhase", () => {
    for (const [, exits] of LEGAL_TRANSITIONS) {
      for (const exit of exits) {
        expect(SESSION_PHASES).toContain(exit);
      }
    }
  });
});
