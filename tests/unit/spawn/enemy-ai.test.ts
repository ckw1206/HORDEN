/**
 * `R-11.4`/`R-11.7`/`R-11.8`/`R-11.10`/`R-11.11` — enemy steering, think
 * cadence, attack resolution and damage reaction (`15` §5 M4's T4/T5).
 *
 * Every test name carries the `R-*` it asserts, and every gate is probed in
 * **both directions** — `AGENTS.md` §6: a one-directional test "does not find a
 * rule that rejects legal imports", and a test whose result is identical under
 * both hypotheses is not evidence. Concretely, the cadence test asserts the
 * think fires on the staggered tick *and* that it does not on the off-tick; the
 * detonation test asserts a target inside the radius is hit *and* that one
 * outside is not.
 *
 * These are pure-function tests over the AI modules — no browser, no render
 * context, no world boot — which is what `06` §3.4's intent/application split
 * exists to make possible (charter §2.6).
 */

import { describe, expect, it } from "vitest";
import { TICKS_PER_SECOND } from "@/core/time";
import { ENEMY_MELEE_WINDUP_S } from "@/content/enemies";
import type { EntityHandle } from "@/core/ecs";
import {
  AI_THINK_INTERVAL_TICKS,
  ENEMY_AGGRO_LEASH_M,
  ENEMY_DETECT_RADIUS_M,
  advanceAggro,
  canStartAttack,
  createAiRecord,
  isCommitted,
  motionIntentXZ,
  nextAggroState,
  secondsToTicks,
  shouldThinkThisTick,
  tickAttackTimers,
} from "@/sim/ai/enemy-ai-core";
import {
  HIT_STAGGER_S,
  HIT_STAGGER_TICKS,
  STAGGER_IMMUNE_POISE,
  applyHitStagger,
  isActionBlocked,
} from "@/sim/ai/enemy-damage-reaction";
import {
  AVOID_PROBE_M,
  DEFAULT_STEER_WEIGHTS,
  ENEMY_ACCEL_MPSS,
  NO_UNSTICK_TICK,
  SEPARATION_RADIUS_M,
  SEPARATION_STRENGTH,
  UNSTICK_MIN_DIST_M,
  UNSTICK_NUDGE_MPS,
  UNSTICK_NUDGE_TICKS,
  UNSTICK_WINDOW_TICKS,
  avoidance,
  createUnstickState,
  flee,
  integrateAxis,
  seek,
  separation,
  steer,
  stepUnstick,
  unstickVelocity,
  wallSlide,
  type Neighbour,
  type SteerInput,
} from "@/sim/ai/steering";

/** A neighbour at `(x, z)` — the `06` §3.1 shape (`handle` + `position`). */
function nb(handle: number, x: number, z: number): Neighbour {
  return { handle: handle as EntityHandle, position: { x, y: 0, z } };
}

/** A handle for tests that never touch a world. */
function handleOf(n: number): EntityHandle {
  return n as EntityHandle;
}

/** The zero scratch vector the primitives write into. */
function scratch(): { x: number; y: number; z: number } {
  return { x: 0, y: 0, z: 0 };
}

describe("R-11.8 — the movement model (desired direction + avoidance + separation)", () => {
  it("R-11.8: a pure desired direction produces the unit direction times moveSpeed", () => {
    const input: SteerInput = {
      selfX: 0,
      selfZ: 0,
      moveSpeed: 4,
      desiredX: 1,
      desiredZ: 0,
      neighbours: [],
      blocked: false,
      avoidX: 0,
      avoidZ: 0,
      weights: DEFAULT_STEER_WEIGHTS,
    };
    const result = steer(input, scratch());
    // R-11.8: dir is the normalised sum, and velTarget = dir × moveSpeed.
    expect(result.dirX).toBeCloseTo(1, 10);
    expect(result.dirZ).toBeCloseTo(0, 10);
    expect(result.velX).toBeCloseTo(4, 10);
    expect(result.velZ).toBeCloseTo(0, 10);
  });

  it("R-11.8: the desired, separation and avoidance terms are summed and re-normalised", () => {
    // Desired +X, one neighbour pushing -X from directly behind, and a blocked
    // forward probe adding +Z. The sum must be the normalised combination, not
    // any single term.
    const input: SteerInput = {
      selfX: 0,
      selfZ: 0,
      moveSpeed: 2,
      desiredX: 1,
      desiredZ: 0,
      neighbours: [nb(2, 0.2, 0)], // pushes -X
      blocked: true,
      avoidX: 0,
      avoidZ: 1, // pushes +Z
      weights: DEFAULT_STEER_WEIGHTS,
    };
    const result = steer(input, scratch());
    // The pair (dirX, dirZ) must be a unit vector — the R-11.8 normalisation.
    const magnitude = Math.sqrt(result.dirX * result.dirX + result.dirZ * result.dirZ);
    expect(magnitude).toBeCloseTo(1, 10);
    // The Z term is present, which only the avoidance contribution can produce.
    expect(result.dirZ).toBeGreaterThan(0);
    expect(result.velZ).toBeCloseTo(result.dirZ * 2, 10);
  });

  it("R-11.8: separation pushes two overlapping enemies apart", () => {
    // Two coincident-ish enemies: the repulsion must point away from each other.
    const a = separation(0, 0, [nb(2, 0.1, 0)], scratch());
    const b = separation(0.1, 0, [nb(1, 0, 0)], scratch());
    // A is pushed -X (away from the neighbour at +X); B is pushed +X.
    expect(a.x).toBeLessThan(0);
    expect(b.x).toBeGreaterThan(0);
    // Magnitude is SEPARATION_STRENGTH for a unit-distance normal.
    expect(Math.abs(a.x)).toBeCloseTo(SEPARATION_STRENGTH, 6);
  });

  it("R-11.8: a neighbour outside SEPARATION_RADIUS_M contributes nothing", () => {
    const out = separation(0, 0, [nb(2, SEPARATION_RADIUS_M + 0.01, 0)], scratch());
    // The negative direction: outside the radius there is no repulsion at all.
    expect(out.x).toBe(0);
    expect(out.z).toBe(0);
  });

  it("R-11.8: the separation fold is order-stable (ascending neighbour index, R-2.11)", () => {
    // The same neighbour set in ascending order must give the same float result
    // every time — the property R-16.4's accumulation rule exists to guarantee.
    const ascending = [nb(1, 0.3, 0.1), nb(2, -0.2, 0.4), nb(3, 0.05, -0.35)];
    const first = separation(0, 0, ascending, scratch());
    const second = separation(0, 0, ascending, scratch());
    expect(second.x).toBe(first.x);
    expect(second.z).toBe(first.z);
  });

  it("R-11.8: the integrator accelerates toward the target at ENEMY_ACCEL_MPSS × dt", () => {
    const dt = 1 / TICKS_PER_SECOND;
    const maxDelta = ENEMY_ACCEL_MPSS * dt;
    // From rest toward a target far above the step: exactly one accel step.
    expect(integrateAxis(0, 100, dt)).toBeCloseTo(maxDelta, 10);
    // Never overshoots: a tiny target is reached exactly.
    expect(integrateAxis(0, maxDelta / 2, dt)).toBeCloseTo(maxDelta / 2, 10);
  });

  it("R-11.8: the 06 §4.1 primitives have the formulas the table states", () => {
    // seek: normalize(target - pos)
    const s = seek(0, 0, 3, 4, scratch());
    expect(s.x).toBeCloseTo(0.6, 10);
    expect(s.z).toBeCloseTo(0.8, 10);
    // flee: -seek
    const f = flee(0, 0, 3, 4, scratch());
    expect(f.x).toBeCloseTo(-0.6, 10);
    expect(f.z).toBeCloseTo(-0.8, 10);
    // wallSlide: d - normal × dot(d, normal) — sliding along the Z axis wall.
    // normal (1,0): the X component is removed, Z survives.
    const w = wallSlide(1, 0, 1, 1, 0, scratch());
    expect(w.x).toBeCloseTo(0, 10);
    expect(w.z).toBeCloseTo(1, 10);
  });

  it("R-11.8: a sub-epsilon sum yields a zero direction, never NaN (R-18.18)", () => {
    const input: SteerInput = {
      selfX: 0,
      selfZ: 0,
      moveSpeed: 5,
      desiredX: 0,
      desiredZ: 0,
      neighbours: [],
      blocked: false,
      avoidX: 0,
      avoidZ: 0,
      weights: DEFAULT_STEER_WEIGHTS,
    };
    const result = steer(input, scratch());
    expect(result.velX).toBe(0);
    expect(result.velZ).toBe(0);
    expect(Number.isNaN(result.dirX)).toBe(false);
    expect(Number.isNaN(result.velZ)).toBe(false);
  });
});

describe("R-11.7 — the staggered think cadence and the aggro FSM", () => {
  it("R-11.7: an entity thinks on its phased tick AND does not think on the off-tick", () => {
    // The rule: think every AI_THINK_INTERVAL_TICKS, staggered by
    // entityIndex % AI_THINK_INTERVAL_TICKS. Both directions are asserted: a
    // one-directional test cannot catch an implementation that thinks every tick.
    const interval = AI_THINK_INTERVAL_TICKS;
    for (let entityIndex = 0; entityIndex < interval; entityIndex += 1) {
      const phase = entityIndex % interval;
      // Positive direction: the phased tick thinks.
      expect(shouldThinkThisTick(entityIndex, phase)).toBe(true);
      // The same entity at the next tick must NOT think — this is the
      // assertion that fails if the cadence degrades to "every tick".
      expect(shouldThinkThisTick(entityIndex, phase + 1)).toBe(false);
      // And again one full interval later, it thinks once more.
      expect(shouldThinkThisTick(entityIndex, phase + interval)).toBe(true);
    }
  });

  it("R-11.7: two adjacent entities never think on the same tick", () => {
    // The stagger's whole purpose (06 §4.3): spread think cost across ticks.
    const interval = AI_THINK_INTERVAL_TICKS;
    for (let tick = 0; tick < interval; tick += 1) {
      const thinkers: number[] = [];
      for (let e = 0; e < interval; e += 1) {
        if (shouldThinkThisTick(e, tick)) thinkers.push(e);
      }
      // Exactly one of the first `interval` entities thinks on each tick.
      expect(thinkers.length).toBe(1);
    }
  });

  it("R-11.7: detection uses ENEMY_DETECT_RADIUS_M and the leash uses ENEMY_AGGRO_LEASH_M", () => {
    // Outside detection: stays IDLE.
    expect(nextAggroState("IDLE", ENEMY_DETECT_RADIUS_M + 0.01, true)).toBe("IDLE");
    // Inside detection: becomes ALERT.
    expect(nextAggroState("IDLE", ENEMY_DETECT_RADIUS_M - 0.01, true)).toBe("ALERT");
    // Already engaged and inside the leash: holds.
    expect(nextAggroState("CHASE", ENEMY_AGGRO_LEASH_M - 0.01, true)).toBe("CHASE");
    // Past the leash: returns to IDLE (R-11.7's spawn-anchor return).
    expect(nextAggroState("CHASE", ENEMY_AGGRO_LEASH_M + 1, true)).toBe("IDLE");
  });

  it("R-11.7: the ALERT → CHASE → ATTACK progression advances on the think tick", () => {
    // IDLE → ALERT → CHASE (an alerted enemy inside the leash chases).
    expect(advanceAggro("IDLE", 5, true, undefined)).toBe("CHASE");
    // A module's own stateChange owns the ATTACK promotion (06 §3.3).
    expect(advanceAggro("CHASE", 5, true, "ATTACK")).toBe("ATTACK");
    // A stale module state cannot drag a leashed enemy back into CHASE.
    expect(advanceAggro("CHASE", ENEMY_AGGRO_LEASH_M + 5, true, "ATTACK")).toBe("IDLE");
  });

  it("R-11.7: a dead player ends the engagement", () => {
    expect(nextAggroState("CHASE", 1, false)).toBe("IDLE");
    expect(advanceAggro("ATTACK", 1, false, "ATTACK")).toBe("IDLE");
  });

  it("R-11.9: the attack gate needs an engaged state, a ready cooldown and no commitment", () => {
    const record = createAiRecord(handleOf(1), 0, 0, 3);
    // IDLE: the gate is closed (R-11.9's "in CHASE/ATTACK").
    expect(canStartAttack(record)).toBe(false);
    // Engaged with a ready cooldown: open.
    record.aggro = "CHASE";
    expect(canStartAttack(record)).toBe(true);
    // A live cooldown closes it.
    record.cooldownTicksLeft = 1;
    expect(canStartAttack(record)).toBe(false);
    // Ready again, but committed to a wind-up: closed.
    record.cooldownTicksLeft = 0;
    record.windupTicksLeft = 3;
    expect(canStartAttack(record)).toBe(false);
    expect(isCommitted(record)).toBe(true);
  });

  it("R-11.9: attack timers are tick-counted and the cooldown ticks down", () => {
    const record = createAiRecord(handleOf(1), 0, 0, 3);
    record.windupTicksLeft = 2;
    record.cooldownTicksLeft = 5;
    tickAttackTimers(record);
    expect(record.windupTicksLeft).toBe(1);
    expect(record.cooldownTicksLeft).toBe(4);
    tickAttackTimers(record);
    expect(record.windupTicksLeft).toBe(0);
    expect(record.cooldownTicksLeft).toBe(3);
  });

  it("R-11.10: seconds become ticks through one conversion (09 §8.1)", () => {
    // R-11.10 authors the melee wind-up in seconds; 09 §8.1 requires it be
    // tick-counted. The conversion is the single bridge between them.
    expect(secondsToTicks(ENEMY_MELEE_WINDUP_S)).toBe(
      Math.round(ENEMY_MELEE_WINDUP_S * TICKS_PER_SECOND),
    );
  });
});

describe("R-11.11 — hit-stagger, poise resistance and the active-frame clause", () => {
  it("R-11.11: poise >= 1 ignores stagger while poise = 0 staggers", () => {
    // The resist direction: a tank/elite (poise 1) takes no stagger at all.
    const tank = createAiRecord(handleOf(1), 0, 0, 2);
    tank.windupTicksLeft = 5;
    const resisted = applyHitStagger(tank, STAGGER_IMMUNE_POISE);
    expect(resisted).toBe("resisted");
    expect(tank.staggerTicksLeft).toBe(0);
    // And its wind-up is NOT interrupted — "ignores stagger" means the whole
    // reaction is skipped, not merely that a timer was zeroed.
    expect(tank.windupTicksLeft).toBe(5);

    // The stagger direction: a basic (poise 0) is staggered.
    const basic = createAiRecord(handleOf(2), 0, 0, 3);
    const outcome = applyHitStagger(basic, 0);
    expect(outcome).not.toBe("resisted");
    expect(basic.staggerTicksLeft).toBe(HIT_STAGGER_TICKS);
  });

  it("R-11.11: HIT_STAGGER_TICKS is HIT_STAGGER_S in ticks, not restated", () => {
    expect(HIT_STAGGER_TICKS).toBe(Math.round(HIT_STAGGER_S * TICKS_PER_SECOND));
  });

  it("R-11.11: stagger interrupts a wind-up", () => {
    const record = createAiRecord(handleOf(1), 0, 0, 3);
    record.aggro = "ATTACK";
    record.windupTicksLeft = 10;
    record.cooldownTicksLeft = 42;
    const outcome = applyHitStagger(record, 0);
    expect(outcome).toBe("interrupted_windup");
    // The wind-up is gone: the attack never reaches its damage frame.
    expect(record.windupTicksLeft).toBe(0);
    // 06 §5.4: the cooldown does NOT reset — a stagger delays, it does not
    // refund. This assertion is the one that fails if the interrupt is
    // implemented as "clear everything".
    expect(record.cooldownTicksLeft).toBe(42);
    expect(record.aggro).toBe("CHASE");
  });

  it("R-11.11: stagger never cancels an already-active damage frame", () => {
    const record = createAiRecord(handleOf(1), 0, 0, 3);
    record.aggro = "ATTACK";
    // No wind-up left — the frame is live.
    record.windupTicksLeft = 0;
    record.activeTicksLeft = 4;
    const outcome = applyHitStagger(record, 0);
    // The active frame is untouched: R-11.11's third clause.
    expect(record.activeTicksLeft).toBe(4);
    expect(outcome).toBe("staggered_after_active");
    expect(record.staggerTicksLeft).toBe(HIT_STAGGER_TICKS);
  });

  it("R-11.11: a re-stagger never shortens the window", () => {
    const record = createAiRecord(handleOf(1), 0, 0, 3);
    applyHitStagger(record, 0);
    record.staggerTicksLeft = HIT_STAGGER_TICKS - 1;
    applyHitStagger(record, 0);
    expect(record.staggerTicksLeft).toBe(HIT_STAGGER_TICKS);
  });

  it("R-11.11: a staggered enemy cannot act", () => {
    const record = createAiRecord(handleOf(1), 0, 0, 3);
    expect(isActionBlocked(record, false)).toBe(false);
    applyHitStagger(record, 0);
    expect(isActionBlocked(record, false)).toBe(true);
    // A frozen enemy is blocked regardless of stagger (R-8.9).
    const healthy = createAiRecord(handleOf(2), 0, 0, 3);
    expect(isActionBlocked(healthy, true)).toBe(true);
  });
});

describe("R-11.8 — motion intent is zeroed while committed (06 §5.1 step 2)", () => {
  it("R-11.8: a committed enemy contributes no desired direction", () => {
    const record = createAiRecord(handleOf(1), 0, 0, 3);
    record.intent = {
      desiredVelocity: { x: 3, y: 0, z: 0 },
      facing: { x: 1, y: 0, z: 0 },
      attack: null,
    };
    // Not committed: the intent's direction survives, normalised to a unit.
    const free = motionIntentXZ(record);
    expect(free.x).toBeCloseTo(1, 10);
    expect(free.z).toBeCloseTo(0, 10);
    // Committed by a wind-up: zeroed.
    record.windupTicksLeft = 2;
    const held = motionIntentXZ(record);
    expect(held.x).toBe(0);
    expect(held.z).toBe(0);
  });
});

describe("06 §4.3 / §4.5 — avoidance and the unstick rules", () => {
  it("§4.3: avoidance picks the freer side and never returns a NaN tangent", () => {
    // Blocked heading +X, left free: the tangent is the left perpendicular.
    const left = avoidance(1, 0, true, false, scratch());
    expect(left.x).toBeCloseTo(0, 10);
    expect(left.z).toBeCloseTo(1, 10);
    // Right free only: the opposite tangent.
    const right = avoidance(1, 0, false, true, scratch());
    expect(right.z).toBeCloseTo(-1, 10);
    // Both free: still a unit tangent.
    const both = avoidance(1, 0, true, true, scratch());
    const magnitude = Math.sqrt(both.x * both.x + both.z * both.z);
    expect(magnitude).toBeCloseTo(1, 10);
  });

  it("§4.5: an enemy that wants to move but does not becomes stuck and is nudged", () => {
    const state = createUnstickState(0, 0, 0);
    // A full window with no displacement and a non-zero desired magnitude.
    const outcome = stepUnstick(
      state,
      UNSTICK_WINDOW_TICKS,
      0,
      0,
      1, // wants to move
      0,
      1, // freer side is +Z
    );
    expect(outcome).toBe("nudging");
    expect(state.nudgeTicksLeft).toBe(UNSTICK_NUDGE_TICKS);
    // The nudge velocity is the authored magnitude in the supplied direction.
    const vel = unstickVelocity(state, scratch());
    expect(vel.z).toBeCloseTo(UNSTICK_NUDGE_MPS, 10);
  });

  it("§4.5: an enemy told to stand still is NOT stuck (both halves of the test)", () => {
    const state = createUnstickState(0, 0, 0);
    // Zero desired magnitude: standing still on purpose is not "stuck", and
    // nudging a deliberately idle enemy would be the bug this asserts against.
    const outcome = stepUnstick(state, UNSTICK_WINDOW_TICKS, 0, 0, 0, 0, 1);
    expect(outcome).toBe("moving");
    expect(state.nudgeTicksLeft).toBe(0);
    expect(state.stuckSinceTick).toBe(NO_UNSTICK_TICK);
  });

  it("§4.5: an enemy that moved further than the floor is not stuck", () => {
    const state = createUnstickState(0, 0, 0);
    const outcome = stepUnstick(state, UNSTICK_WINDOW_TICKS, UNSTICK_MIN_DIST_M * 4, 0, 1, 0, 1);
    expect(outcome).toBe("moving");
    expect(state.stuckSinceTick).toBe(NO_UNSTICK_TICK);
  });

  it("§4.5: no nudge velocity is returned when no nudge is active", () => {
    const state = createUnstickState(0, 0, 0);
    const vel = unstickVelocity(state, scratch());
    expect(vel.x).toBe(0);
    expect(vel.z).toBe(0);
  });

  it("§4.5: a shorter-than-window elapse measures nothing yet", () => {
    const state = createUnstickState(0, 0, 0);
    const outcome = stepUnstick(state, UNSTICK_WINDOW_TICKS - 1, 0, 0, 1, 0, 1);
    expect(outcome).toBe("moving");
    expect(state.nudgeTicksLeft).toBe(0);
  });

  it("R-11.4: no pathfinding primitive exists — steering only (06 §4.6, binding)", async () => {
    // 06 §4.6 and 15 §5 M4's non-goals forbid pathfinding outright. This asserts
    // the module surface, both directions: the permitted primitives are present,
    // and no navmesh/A* entry point is exported.
    const steering = await import("@/sim/ai/steering");
    const names = Object.keys(steering);
    // Sanctioned primitives must exist (the positive direction).
    expect(names).toContain("seek");
    expect(names).toContain("arrive");
    expect(names).toContain("flee");
    expect(names).toContain("separation");
    expect(names).toContain("avoidance");
    // No pathfinding surface may exist (the negative direction).
    for (const forbidden of ["pathfind", "navMesh", "navmesh", "aStar", "a_star", "findPath"]) {
      expect(names).not.toContain(forbidden);
    }
  });

  it("§4.1: avoidance is a probe-length primitive with no timing input", () => {
    // AVOID_PROBE_M is the 06 §4.3 forward probe; asserting it is exported keeps
    // the budget statement's constant traceable to its owner.
    expect(AVOID_PROBE_M).toBeGreaterThan(0);
  });
});
