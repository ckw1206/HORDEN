/**
 * `R-12.2` / `R-12.3` / `R-12.5` / `R-12.7` / `R-12.9` — the boss FSM's transition
 * sequence, its phase rules and its enrage flag (`06` §9.2, §9.3; `15` §5 M4's).
 *
 * Test-file partition: the `boss-` prefix in `tests/unit/spawn/**` belongs to
 * the boss tests.
 *
 * Every assertion names the rule it holds. Two of these are deliberately
 * **negative** cases, because a one-directional test cannot find a rule that
 * over-fires:
 * - `R-12.3`'s "never more than one transition per tick" is asserted by driving HP
 *   **past two thresholds in a single tick** and requiring exactly one transition.
 *   A test that only crossed one threshold would pass against the buggy
 *   delta-based implementation.
 * - `R-12.5`'s "cannot die during `PHASE_TRANSITION`" is asserted by putting HP at
 *   0 while in the transition and requiring the state to *remain*
 *   `PHASE_TRANSITION`.
 */

import { describe, expect, it } from "vitest";
import { secondsToTicks } from "@/core/time";
import { DEATH_DURATION_TICKS } from "@/sim/combat";
import { guardianRootbeast, finalbossRootheart, BOSS_INTRO_S } from "@/content/bosses";
import {
  BOSS_TRANSITION_TICKS,
  advancePhaseAtMostOne,
  createBossFsmState,
  introTicksFor,
  isInvulnerable,
  isTargetable,
  moveWindows,
  phaseAt,
  stepBoss,
  targetPhaseIndex,
  type BossFsmState,
  type BossWorldView,
} from "@/sim/boss";

/** A world view for a triggered encounter with the player in melee range. */
function view(overrides: Partial<BossWorldView> = {}): BossWorldView {
  return {
    tick: 0,
    triggerFired: true,
    distanceToPlayer: 3,
    playerAlive: true,
    reduceMotion: false,
    runTimeS: 0,
    ...overrides,
  };
}

/** A boss FSM at full HP on the Rootbeast record. */
function freshFsm(maxHealth = 1000): BossFsmState {
  return createBossFsmState(guardianRootbeast, maxHealth);
}

/** Drive the FSM from DORMANT through the intro into ACTIVE. */
function toActive(state: BossFsmState): BossFsmState {
  stepBoss(state, view(), 1);
  const introTicks = introTicksFor(false);
  for (let i = 0; i < introTicks; i += 1) stepBoss(state, view(), 1);
  return state;
}

describe("R-12.2 — the top-level state machine", () => {
  it("starts DORMANT and is invulnerable and untargetable there", () => {
    const state = freshFsm();
    expect(state.state).toBe("DORMANT");
    // 06 §9.2's DORMANT row: "nothing (invulnerable) … boss absent from targeting".
    expect(isInvulnerable(state.state)).toBe(true);
    expect(isTargetable(state.state)).toBe(false);
  });

  it("enters INTRO on the encounter trigger and not before (R-13.6)", () => {
    const state = freshFsm();
    // The negative direction: an untriggered encounter must stay DORMANT.
    stepBoss(state, view({ triggerFired: false }), 1);
    expect(state.state).toBe("DORMANT");

    stepBoss(state, view({ triggerFired: true }), 1);
    expect(state.state).toBe("INTRO");
  });

  it("steps the full sequence DORMANT → INTRO → ACTIVE → PHASE_TRANSITION → ACTIVE → DEAD in order", () => {
    const state = freshFsm(1000);
    const seen: string[] = [state.state];

    stepBoss(state, view(), 1);
    seen.push(state.state); // INTRO

    for (let i = 0; i < introTicksFor(false); i += 1) stepBoss(state, view(), 1);
    seen.push(state.state); // ACTIVE

    // Cross the phase-2 threshold (R-12.3: <= 0.66 of max HP).
    state.health = 600;
    stepBoss(state, view(), 1);
    seen.push(state.state); // PHASE_TRANSITION

    for (let i = 0; i < BOSS_TRANSITION_TICKS; i += 1) stepBoss(state, view(), 1);
    seen.push(state.state); // ACTIVE

    state.health = 0;
    stepBoss(state, view(), 1);
    seen.push(state.state); // DEAD

    expect(seen).toEqual(["DORMANT", "INTRO", "ACTIVE", "PHASE_TRANSITION", "ACTIVE", "DEAD"]);
  });

  it("R-12.9 — the intro lasts BOSS_INTRO_S and halves under reduceMotion (R-4.6)", () => {
    expect(introTicksFor(false)).toBe(secondsToTicks(BOSS_INTRO_S));
    expect(introTicksFor(true)).toBe(Math.floor(secondsToTicks(BOSS_INTRO_S) / 2));
    // The rule's two durations are 3.0 s and 1.5 s; assert the tick counts so a
    // seconds/ticks confusion fails here.
    expect(introTicksFor(false)).toBe(180);
    expect(introTicksFor(true)).toBe(90);
  });

  it("R-12.9 — INTRO is invulnerable: damage is suspended (R-14.3)", () => {
    const state = freshFsm();
    stepBoss(state, view(), 1);
    expect(state.state).toBe("INTRO");
    expect(isInvulnerable("INTRO")).toBe(true);
  });

  it("R-7.6 — DEAD runs DEATH_DURATION_S then reports despawn", () => {
    const state = toActive(freshFsm(1000));
    state.health = 0;
    stepBoss(state, view(), 1);
    expect(state.state).toBe("DEAD");
    expect(state.deathTicksLeft).toBe(DEATH_DURATION_TICKS);

    // One tick short of the window: not yet despawned (the negative direction).
    let despawned = false;
    for (let i = 0; i < DEATH_DURATION_TICKS - 1; i += 1) {
      const r = stepBoss(state, view(), 1);
      despawned = despawned || r.despawnNow;
    }
    expect(despawned).toBe(false);

    const last = stepBoss(state, view(), 1);
    expect(last.despawnNow).toBe(true);
  });
});

describe("R-12.3 — phase thresholds", () => {
  it("maps HP fraction to the correct phase index", () => {
    // BOSS_PHASE_THRESHOLDS = [0.66, 0.33].
    expect(targetPhaseIndex(1000, 1000)).toBe(1);
    expect(targetPhaseIndex(661, 1000)).toBe(1);
    expect(targetPhaseIndex(660, 1000)).toBe(2);
    expect(targetPhaseIndex(331, 1000)).toBe(2);
    expect(targetPhaseIndex(330, 1000)).toBe(3);
  });

  it("transitions exactly once on a threshold crossing", () => {
    const state = toActive(freshFsm(1000));
    state.health = 650; // past 0.66
    const r = stepBoss(state, view(), 1);
    expect(r.transitioned).toBe(true);
    expect(state.phaseIndex).toBe(2);
    expect(state.state).toBe("PHASE_TRANSITION");
  });

  it("NEVER transitions twice in one tick — HP past BOTH thresholds still yields one step", () => {
    const state = toActive(freshFsm(1000));
    // Drive HP far past both thresholds in a single call: the implementation is
    // driven with a single step, so "one transition per tick" is what is tested.
    state.health = 10; // past 0.66 AND past 0.33
    const r = stepBoss(state, view(), 1);
    expect(r.transitioned).toBe(true);
    expect(r.toState).toBe("PHASE_TRANSITION");
    // Exactly one phase advanced, not two.
    expect(state.phaseIndex).toBe(2);
    expect(r.enragedNow).toBe(false); // phase 3 not reached yet
  });

  it("advancePhaseAtMostOne clamps a multi-step target to a single step", () => {
    expect(advancePhaseAtMostOne(1, 3)).toBe(2);
    expect(advancePhaseAtMostOne(1, 2)).toBe(2);
    expect(advancePhaseAtMostOne(2, 3)).toBe(3);
    // Never moves backwards, and never past the last phase.
    expect(advancePhaseAtMostOne(3, 1)).toBe(3);
    expect(advancePhaseAtMostOne(3, 3)).toBe(3);
  });

  it("each phase is entered only once — the index is monotonic", () => {
    const state = toActive(freshFsm(1000));
    const indices: number[] = [state.phaseIndex];

    state.health = 600;
    stepBoss(state, view(), 1);
    indices.push(state.phaseIndex);
    for (let i = 0; i < BOSS_TRANSITION_TICKS + 1; i += 1) stepBoss(state, view(), 1);

    state.health = 300;
    stepBoss(state, view(), 1);
    indices.push(state.phaseIndex);
    for (let i = 0; i < BOSS_TRANSITION_TICKS + 1; i += 1) stepBoss(state, view(), 1);

    // Healing back above a threshold must NOT re-enter the earlier phase.
    state.health = 1000;
    stepBoss(state, view(), 1);
    indices.push(state.phaseIndex);

    expect(indices).toEqual([1, 2, 3, 3]);
  });
});

describe("R-12.5 — the phase transition protects the boss", () => {
  it("PHASE_TRANSITION is invulnerable and lasts BOSS_TRANSITION_S", () => {
    const state = toActive(freshFsm(1000));
    state.health = 600;
    stepBoss(state, view(), 1);
    expect(state.state).toBe("PHASE_TRANSITION");
    expect(isInvulnerable(state.state)).toBe(true);
    expect(state.stateTicksLeft).toBe(BOSS_TRANSITION_TICKS);

    // Still in the transition one tick before the end (the negative direction).
    for (let i = 0; i < BOSS_TRANSITION_TICKS - 1; i += 1) stepBoss(state, view(), 1);
    expect(state.state).toBe("PHASE_TRANSITION");
    stepBoss(state, view(), 1);
    expect(state.state).toBe("ACTIVE");
  });

  it("the boss CANNOT die during PHASE_TRANSITION — HP 0 leaves the state intact", () => {
    const state = toActive(freshFsm(1000));
    state.health = 600;
    stepBoss(state, view(), 1);
    expect(state.state).toBe("PHASE_TRANSITION");

    // Drive HP to 0 *inside* the transition. R-12.5: "No damage instance resolves
    // during PHASE_TRANSITION", so the boss cannot die here.
    state.health = 0;
    for (let i = 0; i < BOSS_TRANSITION_TICKS - 1; i += 1) stepBoss(state, view(), 1);
    expect(state.state).toBe("PHASE_TRANSITION");

    // Only on exiting the transition does the death resolve.
    stepBoss(state, view(), 1);
    expect(state.state).toBe("ACTIVE");
    stepBoss(state, view(), 1);
    expect(state.state).toBe("DEAD");
  });

  it("the pending move queue is cleared on transition (R-12.5, 06 §10.2 step 4)", () => {
    const state = toActive(freshFsm(1000));
    // Put a move in flight.
    state.movePhase = "windup";
    state.moveTicksLeft = 40;
    state.moveTicksTotal = 40;
    state.currentMoveId = "rb_slam";

    state.health = 600;
    stepBoss(state, view(), 1);

    expect(state.movePhase).toBe("none");
    expect(state.moveTicksLeft).toBe(0);
    expect(state.currentMoveId).toBeNull();
  });
});

describe("R-12.7 — enrage is a flag, not a state", () => {
  it("is set on entering phase 3 and is not a separate top-level state", () => {
    const state = toActive(freshFsm(1000));
    expect(state.enraged).toBe(false);

    // Two steps are needed because R-12.3 allows only one transition per tick:
    // HP at 300 targets phase 3 while the boss sits in phase 1, so the first
    // crossing advances to phase 2 only. This is the rule working, not a detour.
    state.health = 300;
    const first = stepBoss(state, view(), 1);
    expect(first.transitioned).toBe(true);
    expect(state.phaseIndex).toBe(2);
    expect(first.enragedNow).toBe(false); // phase 2 is not the enrage phase

    // Resolve the first transition, then the second crossing enters phase 3.
    for (let i = 0; i < BOSS_TRANSITION_TICKS; i += 1) stepBoss(state, view(), 1);
    expect(state.state).toBe("ACTIVE");

    const second = stepBoss(state, view(), 1);
    expect(second.transitioned).toBe(true);
    expect(second.enragedNow).toBe(true);
    expect(state.enraged).toBe(true);
    // The state is PHASE_TRANSITION, never "ENRAGED" — 06 §9.2.
    expect(state.state).toBe("PHASE_TRANSITION");
    expect(state.phaseIndex).toBe(3);
  });

  it("is monotonic and permanent — it never clears", () => {
    const state = toActive(freshFsm(1000));
    state.health = 300;
    stepBoss(state, view(), 1);
    for (let i = 0; i < 500; i += 1) stepBoss(state, view(), 1);
    expect(state.enraged).toBe(true);
  });

  it("floors every wind-up at BOSS_MIN_WINDUP_S (0.40 s) once enraged", () => {
    const phase1 = phaseAt(guardianRootbeast, 1)!;
    const swipe = phase1.moves.find((m) => m.id === "rb_swipe")!;
    const floorTicks = secondsToTicks(0.4);

    const calm = moveWindows(phase1, swipe, false);
    const angry = moveWindows(phase1, swipe, true);

    // 0.80 s × 0.80 = 0.64 s, above the 0.40 s floor.
    expect(calm.windupTicks).toBe(secondsToTicks(0.8));
    expect(angry.windupTicks).toBe(Math.round(secondsToTicks(0.8) * 0.8));
    expect(angry.windupTicks).toBeGreaterThanOrEqual(floorTicks);
  });

  it("the floor binds even when the multiplication would go below it", () => {
    const phase1 = phaseAt(guardianRootbeast, 1)!;
    // A move authored at the floor: enrage's ×0.8 would take it below, so the
    // floor must hold. This is the negative direction for R-12.7's "still >=".
    const stumpy = { windupS: 0.4, activeS: 0.3, recoveryS: 0.7 };
    const angry = moveWindows(phase1, stumpy, true);
    expect(angry.windupTicks).toBe(secondsToTicks(0.4));
  });

  it("scales recovery by the phase's recoveryMult (R-12.4)", () => {
    const p1 = phaseAt(guardianRootbeast, 1)!;
    const p3 = phaseAt(guardianRootbeast, 3)!;
    const move = { windupS: 0.8, activeS: 0.3, recoveryS: 0.7 };

    expect(moveWindows(p1, move, false).recoveryTicks).toBe(
      Math.round(secondsToTicks(0.7) * p1.recoveryMult),
    );
    // Phase 3's recovery multiplier is the smallest, so its window is shortest.
    expect(moveWindows(p3, move, false).recoveryTicks).toBeLessThan(
      moveWindows(p1, move, false).recoveryTicks,
    );
  });
});

describe("R-12.11 — boss scaling", () => {
  it("health scales by 1 + BOSS_HEALTH_SCALE_COEF*(D-1), damage by 1 + BOSS_DAMAGE_SCALE_COEF*(D-1)", async () => {
    const { bossHealthMult, bossDamageMult, scaleBossStats } = await import("@/sim/boss");
    // At D = 1 nothing is scaled — the property that makes it safe unconditionally.
    expect(bossHealthMult(1)).toBe(1);
    expect(bossDamageMult(1)).toBe(1);
    // At D = 3, health is 1 + 0.15*2 = 1.3 and damage is 1 + 0.35*2 = 1.7 (D-93).
    expect(bossHealthMult(3)).toBe(1.3);
    expect(bossDamageMult(3)).toBeCloseTo(1.7, 12);
    // The damage factor is not the bare D.
    expect(bossDamageMult(3)).not.toBe(3);

    const scaled = scaleBossStats(1000, 10, 3);
    expect(scaled.maxHealth).toBeCloseTo(1300, 10);
    expect(scaled.damage).toBeCloseTo(17, 10);
  });
});

describe("R-12.1 — the two MVP bosses are the only bosses (15 §5 M4 non-goals)", () => {
  it("the catalogue holds exactly two records and no mini-boss", async () => {
    const { BOSS_DEFS } = await import("@/content/bosses");
    expect(BOSS_DEFS).toHaveLength(2);
    expect(BOSS_DEFS.map((d) => d.id)).toEqual(["guardian_rootbeast", "finalboss_rootheart"]);
  });

  it("only the final boss is flagged final (R-12.13, R-1.11)", () => {
    expect(guardianRootbeast.isFinal).toBe(false);
    expect(finalbossRootheart.isFinal).toBe(true);
  });

  it("every phase is slowImmune and the boss profile is 'boss' (R-12.10)", () => {
    for (const def of [guardianRootbeast, finalbossRootheart]) {
      expect(def.cc).toBe("boss");
      for (const phase of def.phases) {
        expect(phase.slowImmune).toBe(true);
      }
    }
  });
});
