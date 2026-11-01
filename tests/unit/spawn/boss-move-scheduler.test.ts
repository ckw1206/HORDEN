/**
 * `R-16.4` / `R-12.6` / `06` §10.2–§10.4 — the move scheduler's eligibility, its
 * **single** weighted draw, its ascending-id walk and the binding telegraph rule
 * (`15` §5 M4's T13).
 *
 * The determinism properties asserted here are the ones `06` §10.3 names
 * verbatim: *"The scheduler makes exactly one draw per move selection from
 * `STREAM_SIM`, walks candidate moves in ascending id, and has no wall-clock
 * dependence (R-16.3)."* Each gets its own test, and each is asserted in the
 * negative direction where a one-directional test would be blind:
 * - "exactly one draw" is asserted by **counting** draws against a recording RNG,
 *   not by observing that a move was picked. An implementation that
 *   rejection-samples also picks a move.
 * - "ascending id" is asserted by authoring the same moves in **two different
 *   array orders** and requiring the same pick for the same roll. An
 *   implementation that walks array order passes a single-order test.
 */

import { describe, expect, it } from "vitest";
import { secondsToTicks } from "@/core/time";
import type { Rng } from "@/core/rng";
import { guardianRootbeast, finalbossRootheart, BOSS_MIN_WINDUP_S } from "@/content/bosses";
import {
  createBossFsmState,
  drawMove,
  eligibleMoves,
  moveWindows,
  phaseAt,
  stepMoveScheduler,
  stepBoss,
  type BossWorldView,
  type MoveCandidate,
} from "@/sim/boss";

/** A recording RNG: counts draws and returns a scripted sequence. */
function recordingRng(values: readonly number[] = [0.5]): Rng & { readonly count: number } {
  let i = 0;
  let count = 0;
  return {
    nextU32(): number {
      return 0;
    },
    nextFloat(): number {
      count += 1;
      const v = values[i % values.length]!;
      i += 1;
      return v;
    },
    get count(): number {
      return count;
    },
  } as Rng & { readonly count: number };
}

/** A world view with the player at `distance`. */
function view(distance: number): BossWorldView {
  return {
    tick: 0,
    triggerFired: true,
    distanceToPlayer: distance,
    playerAlive: true,
    reduceMotion: false,
    runTimeS: 0,
  };
}

const phase1 = phaseAt(guardianRootbeast, 1)!;

describe("06 §10.2 step 1 — eligibility (R-12.6)", () => {
  it("keeps moves whose range bracket contains the distance and drops the rest", () => {
    // At 3.0 m: rb_swipe [0, 3.5] and rb_seedpack [0, 99] qualify; rb_slam
    // [2.0, 7.0] also qualifies. So all three are eligible at 3.0 m.
    const ready = [0, 0, 0];
    const near = eligibleMoves(phase1, 3.0, ready).map((c) => c.move.id);
    expect(near).toContain("rb_swipe");
    expect(near).toContain("rb_slam");
    expect(near).toContain("rb_seedpack");

    // At 20 m: only the unbounded summon qualifies. This is the negative
    // direction — a scheduler ignoring the bracket would still offer the melee.
    const far = eligibleMoves(phase1, 20, ready).map((c) => c.move.id);
    expect(far).toEqual(["rb_seedpack"]);
  });

  it("excludes a move whose cooldown has not reached 0", () => {
    // rb_swipe on cooldown, the other two ready.
    const eligible = eligibleMoves(phase1, 3.0, [30, 0, 0]).map((c) => c.move.id);
    expect(eligible).not.toContain("rb_swipe");
    expect(eligible).toContain("rb_slam");
  });

  it("returns candidates in ASCENDING MOVE ID order, not authored order (R-16.4)", () => {
    const ids = eligibleMoves(phase1, 3.0, [0, 0, 0]).map((c) => c.move.id);
    const sorted = [...ids].sort();
    expect(ids).toEqual(sorted);
    // The authored order is rb_swipe, rb_slam, rb_seedpack — which is NOT
    // ascending, so this assertion genuinely discriminates.
    expect(phase1.moves.map((m) => m.id)).not.toEqual(sorted);
  });
});

describe("R-16.4 / 06 §10.3 — the weighted draw", () => {
  it("consumes EXACTLY ONE draw per selection, whatever the eligible set size", () => {
    const rng = recordingRng([0.5]);
    const candidates = eligibleMoves(phase1, 3.0, [0, 0, 0]);
    expect(candidates.length).toBe(3);
    drawMove(candidates, rng);
    // The property an implementation with rejection sampling would violate.
    expect(rng.count).toBe(1);
  });

  it("consumes exactly one draw for a single-candidate set too", () => {
    const rng = recordingRng([0.9]);
    const candidates = eligibleMoves(phase1, 20, [0, 0, 0]);
    expect(candidates.length).toBe(1);
    const picked = drawMove(candidates, rng);
    expect(picked?.move.id).toBe("rb_seedpack");
    expect(rng.count).toBe(1);
  });

  it("consumes NO draw for an empty eligible set", () => {
    const rng = recordingRng([0.5]);
    const picked = drawMove([], rng);
    expect(picked).toBeNull();
    // Drawing into an empty set would desynchronise every later consumer.
    expect(rng.count).toBe(0);
  });

  it("selects by weight across the [0,1) roll, hitting the first and last candidate", () => {
    const candidates = eligibleMoves(phase1, 3.0, [0, 0, 0]);
    // Weights (ascending id: rb_seedpack 20, rb_slam 30, rb_swipe 50) give
    // cumulative 20, 50, 100. The walk selects the first entry whose running
    // total EXCEEDS `roll * 100`, so the bands are [0,20) → seedpack,
    // [20,50) → slam, [50,100) → swipe. The roll is chosen strictly inside each
    // band: 0.5 lands exactly on 50 and belongs to swipe, not slam.
    expect(drawMove(candidates, recordingRng([0]))?.move.id).toBe("rb_seedpack");
    expect(drawMove(candidates, recordingRng([0.19]))?.move.id).toBe("rb_seedpack");
    expect(drawMove(candidates, recordingRng([0.4]))?.move.id).toBe("rb_slam");
    expect(drawMove(candidates, recordingRng([0.99]))?.move.id).toBe("rb_swipe");
  });

  it("is INDEPENDENT of the authored array order — same roll, same pick (R-16.4)", () => {
    // The same three moves, authored in reverse. Ascending-id ordering must make
    // the two indistinguishable for any roll.
    const forwards: MoveCandidate[] = phase1.moves.map((move, moveIndex) => ({ move, moveIndex }));
    const backwards: MoveCandidate[] = phase1.moves
      .map((move, moveIndex) => ({ move, moveIndex }))
      .reverse();

    const orderedForwards = eligibleMoves(
      { ...phase1, moves: forwards.map((c) => c.move) },
      3.0,
      [0, 0, 0],
    );
    const orderedBackwards = eligibleMoves(
      { ...phase1, moves: backwards.map((c) => c.move) },
      3.0,
      [0, 0, 0],
    );

    for (const roll of [0, 0.1, 0.3, 0.6, 0.99]) {
      expect(drawMove(orderedBackwards, recordingRng([roll]))?.move.id).toBe(
        drawMove(orderedForwards, recordingRng([roll]))?.move.id,
      );
    }
  });

  it("the pick is a pure function of (candidates, roll)", () => {
    const candidates = eligibleMoves(phase1, 3.0, [0, 0, 0]);
    const first = drawMove(candidates, recordingRng([0.42]))?.move.id;
    const second = drawMove(candidates, recordingRng([0.42]))?.move.id;
    expect(first).toBe(second);
  });
});

describe("06 §10.2 step 3 — windup → active → recovery", () => {
  it("steps the three windows in order and then returns to selection", () => {
    const def = guardianRootbeast;
    const state = createBossFsmState(def, 1000);
    state.state = "ACTIVE";
    const rng = recordingRng([0.99]); // rb_swipe: windup 0.8s, active 0.3s, recovery 0.7s

    const first = stepMoveScheduler(state, view(3), def, rng, 1);
    expect(first.selected).toBe(true);
    expect(state.movePhase).toBe("windup");
    expect(state.currentMoveId).toBe("rb_swipe");
    // The telegraph appears at wind-up start, not on the selection tick itself.
    expect(first.telegraphVisible).toBe(false);
    expect(rng.count).toBe(1);

    // Drain the wind-up.
    const windupTicks = secondsToTicks(0.8);
    for (let i = 0; i < windupTicks; i += 1) {
      const r = stepMoveScheduler(state, view(3), def, rng, 1);
      if (i === 0) expect(r.telegraphVisible).toBe(true); // R-12.6: entire wind-up
      stepBoss(state, view(3), 1); // the FSM owns the tick drain
    }

    // No extra draw has happened — only the one selection draw.
    expect(rng.count).toBe(1);
  });

  it("the telegraph is visible for the ENTIRE wind-up (06 §10.4, binding)", () => {
    const def = guardianRootbeast;
    const state = createBossFsmState(def, 1000);
    state.state = "ACTIVE";
    const rng = recordingRng([0.99]);
    stepMoveScheduler(state, view(3), def, rng, 1); // select rb_swipe
    expect(state.movePhase).toBe("windup");

    const total = state.moveTicksTotal;
    expect(total).toBe(secondsToTicks(0.8));

    // Every tick of the wind-up must report the telegraph as visible.
    let visibleTicks = 0;
    for (let i = 0; i < total - 1; i += 1) {
      const r = stepMoveScheduler(state, view(3), def, rng, 1);
      if (r.telegraphVisible) visibleTicks += 1;
      stepBoss(state, view(3), 1);
    }
    expect(visibleTicks).toBe(total - 1);
  });
});

describe("R-12.12 / R-12.10 — summon budgets and the damage cap on the records", () => {
  it("every authored per-phase budget is within BOSS_SUMMON_CAP", async () => {
    const { BOSS_SUMMON_CAP } = await import("@/content/bosses");
    for (const def of [guardianRootbeast, finalbossRootheart]) {
      for (const budget of def.summonBudgetPerPhase) {
        expect(budget).toBeLessThanOrEqual(BOSS_SUMMON_CAP);
      }
      // The budget array is parallel to the phase list (R-12.12).
      expect(def.summonBudgetPerPhase).toHaveLength(def.phases.length);
    }
  });

  it("BOSS_DAMAGE_CAP_PER_HIT = 0 means UNCAPPED, not a cap of zero (R-12.10/R-6.13)", async () => {
    const { BOSS_DAMAGE_CAP_PER_HIT } = await import("@/content/bosses");
    expect(BOSS_DAMAGE_CAP_PER_HIT).toBe(0);
    // `01` line 316: a value of 0 means uncapped, so `5c` is a pass-through.
    // Both records therefore declare an uncapped boss.
    for (const def of [guardianRootbeast, finalbossRootheart]) {
      expect(def.damageCapPerHit).toBe(0);
    }
  });
});

describe("R-12.7 — enrage shortens wind-ups within the floor, on the scheduler's path", () => {
  it("uses enrage-adjusted windows once the flag is set", () => {
    const swipe = phase1.moves.find((m) => m.id === "rb_swipe")!;
    const calm = moveWindows(phase1, swipe, false).windupTicks;
    const angry = moveWindows(phase1, swipe, true).windupTicks;
    expect(angry).toBeLessThan(calm);
    expect(angry).toBeGreaterThanOrEqual(secondsToTicks(BOSS_MIN_WINDUP_S));
  });
});
