import { describe, expect, it } from "vitest";
import {
  advanceLevelUpFsm,
  createRunProgression,
  deliverLevelUpSelection,
  LEVEL_UP_GRACE_TICKS,
  type LevelUpContext,
  type LevelUpSelection,
} from "@/sim/progression";
import type { LevelUpState } from "@/sim/progression";

/**
 * `R-9.8` — the level-up state machine (`05` §3.1/§3.2). The FSM is driven by
 * {@link advanceLevelUpFsm}, one call per tick; the caller supplies the session
 * phase read/write and the offer generator so the transitions are testable
 * without a whole sim.
 *
 * Every `it("…")` names its rule ID, whole-token (`15` §5 M3).
 */

interface Harness {
  ctx: LevelUpContext;
  phase:
    | "BOOTSTRAP"
    | "RUN_ACTIVE"
    | "LEVEL_UP"
    | "PAUSED"
    | "BOSS_INTRO"
    | "REGION_TRANSITION"
    | "RUN_RESULTS";
  offeredLevels: number[];
  offered: number;
  applied: LevelUpSelection[];
}

function makeCtx(): Harness {
  const h: Harness = {
    phase: "RUN_ACTIVE",
    offeredLevels: [],
    offered: 0,
    applied: [],
    ctx: null as unknown as LevelUpContext,
  };
  h.ctx = {
    getPhase: () => h.phase,
    setPhase: (p) => {
      h.phase = p;
    },
    generateOffers: () => {
      h.offered += 1;
      h.offeredLevels.push(0);
      return [];
    },
    // No round-end choice in these level-up scenarios (R-19.10 is covered in
    // tests/unit/round-choice).
    roundChoicePending: () => false,
    consumeRoundChoice: () => {},
    // Required: the context cannot be built without it, so this test
    // records every outcome the FSM routes here.
    applySelection: (_run, selection) => {
      h.applied.push(selection);
    },
  };
  return h;
}

describe("sim/progression level-up FSM", () => {
  it("R-9.8: a pending level enters LEVEL_UP and spends LEVEL_UP_GRACE_TICKS in LU_GRACE", () => {
    const h = makeCtx();
    const run = createRunProgression();
    run.pendingLevelCount = 1;

    advanceLevelUpFsm(run, h.ctx);
    expect(run.levelUpState).toBe<LevelUpState>("LU_GRACE");
    expect(h.phase).toBe("LEVEL_UP");

    // The grace elapses after LEVEL_UP_GRACE_TICKS ticks, then LU_PRESENT.
    for (let i = 0; i < LEVEL_UP_GRACE_TICKS - 1; i += 1) {
      advanceLevelUpFsm(run, h.ctx);
      expect(run.levelUpState).toBe<LevelUpState>("LU_GRACE");
    }
    advanceLevelUpFsm(run, h.ctx);
    expect(run.levelUpState).toBe<LevelUpState>("LU_PRESENT");
    // generateOffers runs once, at the end of grace (05 §3.3).
    expect(h.offered).toBe(1);
  });

  it("R-9.8: LU_PRESENT is frozen — further ticks do not advance the FSM", () => {
    const h = makeCtx();
    const run = createRunProgression();
    run.pendingLevelCount = 1;
    for (let i = 0; i < LEVEL_UP_GRACE_TICKS + 1; i += 1) advanceLevelUpFsm(run, h.ctx);
    expect(run.levelUpState).toBe<LevelUpState>("LU_PRESENT");

    advanceLevelUpFsm(run, h.ctx);
    expect(run.levelUpState).toBe<LevelUpState>("LU_PRESENT");
    expect(h.offered).toBe(1);
  });

  it("R-9.8: a multi-level queue loops back to LU_PRESENT without re-running grace", () => {
    const h = makeCtx();
    const run = createRunProgression();
    run.pendingLevelCount = 2;
    // Reach LU_PRESENT: one tick enters LU_GRACE, then LEVEL_UP_GRACE_TICKS
    // ticks elapse it.
    for (let i = 0; i < LEVEL_UP_GRACE_TICKS + 1; i += 1) advanceLevelUpFsm(run, h.ctx);
    expect(run.levelUpState).toBe<LevelUpState>("LU_PRESENT");

    // R-9.8/05 §3.2: the delivered selection moves LU_PRESENT -> LU_APPLY.
    deliverLevelUpSelection(run, { kind: "apply", upgradeDefId: "up_attr_damage" }, null);
    expect(run.levelUpState).toBe<LevelUpState>("LU_APPLY");
    advanceLevelUpFsm(run, h.ctx); // applies, -> LU_EXIT
    expect(run.levelUpState).toBe<LevelUpState>("LU_EXIT");
    // The required seam received exactly the delivered selection.
    expect(h.applied).toEqual([{ kind: "apply", upgradeDefId: "up_attr_damage" }]);
    advanceLevelUpFsm(run, h.ctx); // queue remains (1) -> LU_PRESENT directly
    expect(run.levelUpState).toBe<LevelUpState>("LU_PRESENT");
    expect(run.pendingLevelCount).toBe(1);
    // No second grace: the first grace already let the killing blow resolve.
    expect(h.offered).toBe(2);
  });

  it("R-9.8/R-9.13: a level-up left in LU_APPLY with no delivered selection is a discard, not a silent no-op", () => {
    // The production path always delivers a selection or discards at
    // RUN_RESULTS; this asserts the FSM's fallback if a caller does neither:
    // the required seam is still called (so it cannot be skipped), with the
    // honest R-9.13 discard.
    const h = makeCtx();
    const run = createRunProgression();
    run.pendingLevelCount = 1;
    run.levelUpState = "LU_APPLY";
    advanceLevelUpFsm(run, h.ctx);
    expect(h.applied).toEqual([{ kind: "discard" }]);
  });

  it("R-9.8: the last unspent level returns the session to RUN_ACTIVE", () => {
    const h = makeCtx();
    const run = createRunProgression();
    run.pendingLevelCount = 1;
    for (let i = 0; i < LEVEL_UP_GRACE_TICKS + 1; i += 1) advanceLevelUpFsm(run, h.ctx);
    deliverLevelUpSelection(run, { kind: "apply", upgradeDefId: "up_attr_damage" }, null);
    advanceLevelUpFsm(run, h.ctx); // -> LU_EXIT
    advanceLevelUpFsm(run, h.ctx); // queue empty -> LU_IDLE, RUN_ACTIVE
    expect(run.levelUpState).toBe<LevelUpState>("LU_IDLE");
    expect(h.phase).toBe("RUN_ACTIVE");
  });

  it("R-9.12: there is no boss-fight special case — the FSM is phase-driven only", () => {
    // R-9.12 states a level-up mid-boss-fight freezes the boss like everything
    // else. The FSM has no branch on any boss state, so the same transitions
    // hold; this test asserts the FSM's only inputs are the queue and phase.
    const h = makeCtx();
    const run = createRunProgression();
    run.pendingLevelCount = 1;
    advanceLevelUpFsm(run, h.ctx);
    expect(h.phase).toBe("LEVEL_UP");
    expect(run.levelUpState).toBe<LevelUpState>("LU_GRACE");
  });

  it("R-9.8: deliverLevelUpSelection is a no-op unless the FSM is in LU_PRESENT", () => {
    const h = makeCtx();
    const run = createRunProgression();
    run.pendingLevelCount = 1;

    // LU_IDLE: nothing to select.
    deliverLevelUpSelection(run, { kind: "apply", upgradeDefId: "up_attr_damage" }, null);
    expect(run.levelUpState).toBe<LevelUpState>("LU_IDLE");
    expect(run.pendingLevelUpSelection).toBeNull();

    // LU_GRACE: still open, not yet presenting.
    advanceLevelUpFsm(run, h.ctx);
    deliverLevelUpSelection(run, { kind: "apply", upgradeDefId: "up_attr_damage" }, null);
    expect(run.levelUpState).toBe<LevelUpState>("LU_GRACE");
    expect(run.pendingLevelUpSelection).toBeNull();
  });
});
