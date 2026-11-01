import { describe, expect, it } from "vitest";
import type { SessionPhase } from "@/core/content-enums";
import { SimInvariantError } from "@/core/errors";
import {
  LEGAL_TRANSITIONS,
  MIN_RUN_TICKS,
  SESSION_PHASES,
  createWorldSessionFsm,
  type SessionWorldAccess,
} from "@/sim/session";

// Task 4 (M5-T4), `01` R-1.14 / R-1.16 — the world-binding seam.
//
// `SessionFsm` owns the table; `createWorldSessionFsm` owns the *commit* — it
// writes the phase through to `world.run.phase` (`02` §2.2's `run` row, which
// R-16.5 hashes) and fires the `02` §8.2 `SessionPhaseChanged` hook. This suite
// tests that seam against a bare accessor object rather than a real `World`,
// because the FSM has no business knowing what a `World` is (`10` §3.2 does not
// list `sim/bootstrap` for this module).
//
// The property under test, stated so it can be falsified: **a refused
// transition mutates nothing, and an accepted one commits the new phase to the
// world before the observer runs.** Both directions are asserted, and the
// counts are asserted, for the reason `AGENTS.md` §6 gives.

/** A world-shaped fixture: the three accessors plus observable commit history. */
function fixture(startPhase: SessionPhase, startTick = 0) {
  const state = { phase: startPhase, tick: startTick };
  const seen: Array<{ from: SessionPhase; to: SessionPhase }> = [];
  const access: SessionWorldAccess = {
    getPhase: () => state.phase,
    setPhase: (phase) => {
      state.phase = phase;
    },
    getTick: () => state.tick,
  };
  const bound = createWorldSessionFsm(access, (from, to) => {
    // The observer reads the world, not its argument, so this records what was
    // ACTUALLY committed — if the commit happened after the notification, this
    // would record the stale phase and the test would catch it.
    seen.push({ from, to });
    expect(state.phase).toBe(to);
  });
  return { state, seen, access, bound };
}

describe("R-1.14 — createWorldSessionFsm commits to the world", () => {
  it("seeds from the world's current phase without changing it", () => {
    const { state, seen, bound } = fixture("PAUSED");
    expect(bound.phase).toBe("PAUSED");
    expect(bound.fsm.phase).toBe("PAUSED");
    // Construction is not a transition: no state change, no notification.
    expect(state.phase).toBe("PAUSED");
    expect(seen).toHaveLength(0);
  });

  it("writes the new phase through on a legal transition and returns the from-state", () => {
    const { state, seen, bound } = fixture("BOOTSTRAP");
    const from = bound.transition("RUN_ACTIVE");
    expect(from).toBe("BOOTSTRAP");
    expect(state.phase).toBe("RUN_ACTIVE");
    expect(bound.phase).toBe("RUN_ACTIVE");
    expect(seen).toEqual([{ from: "BOOTSTRAP", to: "RUN_ACTIVE" }]);
  });

  it("fires SessionPhaseChanged with from and to for each accepted transition", () => {
    const { seen, bound } = fixture("BOOTSTRAP");
    bound.transition("RUN_ACTIVE");
    bound.transition("LEVEL_UP");
    bound.transition("RUN_ACTIVE");
    expect(seen).toEqual([
      { from: "BOOTSTRAP", to: "RUN_ACTIVE" },
      { from: "RUN_ACTIVE", to: "LEVEL_UP" },
      { from: "LEVEL_UP", to: "RUN_ACTIVE" },
    ]);
  });

  it("throws on an illegal transition and mutates neither the world nor the FSM", () => {
    const { state, seen, bound } = fixture("BOOTSTRAP");
    expect(() => bound.transition("RUN_RESULTS")).toThrow(SimInvariantError);
    expect(state.phase).toBe("BOOTSTRAP");
    expect(bound.phase).toBe("BOOTSTRAP");
    // A refused transition is not a partial one: no observer fired.
    expect(seen).toHaveLength(0);
  });

  it("reads the tick at call time, so the R-1.16 guard follows the live tick", () => {
    // A cached tick would be decided once and then go stale. This advances the
    // world's tick between calls and asserts the guard tracks it.
    const { state, bound } = fixture("RUN_ACTIVE", 0);
    expect(() => bound.transition("RUN_RESULTS")).toThrow(SimInvariantError);
    expect(state.phase).toBe("RUN_ACTIVE");

    // Still too young at 59.
    state.tick = MIN_RUN_TICKS - 1;
    expect(() => bound.transition("RUN_RESULTS")).toThrow(SimInvariantError);
    expect(state.phase).toBe("RUN_ACTIVE");

    // Legal at 60 — without reconstructing the FSM.
    state.tick = MIN_RUN_TICKS;
    expect(bound.transition("RUN_RESULTS")).toBe("RUN_ACTIVE");
    expect(state.phase).toBe("RUN_RESULTS");
  });

  it("tryTransition commits on success and mutates nothing on refusal", () => {
    const { state, seen, bound } = fixture("RUN_ACTIVE", MIN_RUN_TICKS);
    expect(bound.tryTransition("PAUSED")).toBeNull();
    expect(state.phase).toBe("PAUSED");
    expect(seen).toEqual([{ from: "RUN_ACTIVE", to: "PAUSED" }]);

    const refusal = bound.tryTransition("BOSS_INTRO");
    expect(refusal).not.toBeNull();
    expect(refusal?.ruleId).toBe("R-1.14");
    expect(state.phase).toBe("PAUSED");
    expect(seen).toHaveLength(1);
  });

  it("works without an observer — its absence loses a notification, never state", () => {
    const state = { phase: "BOOTSTRAP" as SessionPhase, tick: MIN_RUN_TICKS };
    const bound = createWorldSessionFsm({
      getPhase: () => state.phase,
      setPhase: (phase) => {
        state.phase = phase;
      },
      getTick: () => state.tick,
    });
    bound.transition("RUN_ACTIVE");
    expect(state.phase).toBe("RUN_ACTIVE");
    expect(bound.phase).toBe("RUN_ACTIVE");
  });

  it("the bound FSM's decision matches the bare FSM's on the whole cross-product", () => {
    // The commit layer may not change which transitions are legal. This is the
    // same control as the table test's count assertion, applied to the binding.
    //
    // The expected counts are DERIVED from `LEGAL_TRANSITIONS` and then asserted
    // against an independent constant as well, so neither a wrong literal nor a
    // wrong table can pass: R-1.14's table sums to 1+5+1+2+1+2+1 = 13 legal
    // edges and 49 − 13 = 36 refused.
    const expectedAccepted = SESSION_PHASES.reduce(
      (total, from) => total + (LEGAL_TRANSITIONS.get(from)?.size ?? 0),
      0,
    );
    expect(expectedAccepted).toBe(13);

    let accepted = 0;
    let refused = 0;
    for (const from of SESSION_PHASES) {
      for (const to of SESSION_PHASES) {
        const { state, bound } = fixture(from, MIN_RUN_TICKS);
        const refusal = bound.tryTransition(to);
        if (refusal === null) {
          accepted += 1;
          expect(state.phase).toBe(to);
        } else {
          refused += 1;
          expect(state.phase).toBe(from);
        }
      }
    }
    expect(accepted).toBe(expectedAccepted);
    expect(accepted).toBe(13);
    expect(refused).toBe(36);
    expect(accepted + refused).toBe(SESSION_PHASES.length * SESSION_PHASES.length);
  });
});

describe("R-1.14 — the bound FSM is the single writer of the phase (M5 T7)", () => {
  it("the phase no longer goes stale, because the FSM observes the live world", () => {
    // **This test previously pinned the opposite behaviour.** Until M5 T7,
    // `sim/systems/level-up-system.ts` wrote `sim.world.run.phase` with a bare
    // assignment, and this test asserted that a bound FSM constructed before such
    // a write reported a *stale* `RUN_ACTIVE` — a documented gap, pinned honestly
    // rather than papered over, with the remediation (route that write through
    // this seam) reported as a follow-up for the owning task.
    //
    // M5 T7 landed exactly that remediation: `level-up-system`'s `setPhase` now
    // calls `sim.session.transition(phase)`, so the FSM is the phase's single
    // writer. The stale behaviour this test used to pin is therefore **gone**,
    // and a test still pinning it would be asserting a defect that no longer
    // exists — which is why it is rewritten here rather than left passing.
    //
    // What is asserted now, in both directions (§6: illegal input must fail AND
    // sanctioned input must pass):
    //   1. The FSM's `phase` is a live read of the world, never a private copy.
    //   2. A move the table allows is *performed*, on the world.
    //   3. A move the table does not allow is *refused*, and the world is not
    //      moved — the property that makes "single writer" mean something.
    const state = { phase: "RUN_ACTIVE" as SessionPhase, tick: MIN_RUN_TICKS };
    const access = {
      getPhase: () => state.phase,
      setPhase: (phase: SessionPhase) => {
        state.phase = phase;
      },
      getTick: () => state.tick,
    };
    const bound = createWorldSessionFsm(access);
    expect(bound.phase).toBe("RUN_ACTIVE");

    // A legal `R-1.14` edge, performed through the seam: the world moves with it.
    expect(bound.transition("LEVEL_UP")).toBe("RUN_ACTIVE");
    expect(state.phase).toBe("LEVEL_UP");
    // The live read follows the world rather than a snapshot taken at
    // construction — the exact staleness the old test pinned.
    expect(bound.phase).toBe("LEVEL_UP");

    // The other direction: an edge `R-1.14` does not list is refused, and the
    // world is left where it was. Without this half, "single writer" would be
    // satisfied by a seam that wrote anything it was asked for.
    expect(() => bound.transition("BOSS_INTRO")).toThrow();
    expect(state.phase).toBe("LEVEL_UP");

    // And back, so the pair is genuinely a round trip rather than one-way.
    expect(bound.transition("RUN_ACTIVE")).toBe("LEVEL_UP");
    expect(state.phase).toBe("RUN_ACTIVE");
  });
});
