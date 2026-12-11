/**
 * `sim/stage` module tests — the Classic run graph, the `R-1.10` award arithmetic,
 * the portal charge, and the final gate (`07` §8–§11, `01` R-1.9, R-1.10,
 * R-1.12, R-13.4, R-13.5, R-13.6).
 *
 * **What these tests are for (`AGENTS.md` §4, §6).** Every test asserts a **real
 * value** read from the rule it names, so it fails if the implementation body is
 * deleted — a test that still passes body-less is a defect. Every rule with two
 * directions is tested in **both**: the charge must accrue *and* must reset; a
 * `wave` region must spawn a portal *and* a `final_boss` region must not; the
 * third `R-1.10` award must be refused *and* the first two must be granted. A
 * one-directional test cannot find a rule that rejects legal input (`AGENTS.md`
 * §6's earned lesson).
 *
 * Imports go through the module barrel `@/sim/stage` (IA-1: cross-module imports
 * terminate at a barrel), so these tests also hold the public surface to the barrel's
 * export list (`10` §4.1).
 */

import { describe, expect, it } from "vitest";
import {
  BOSS_TRIGGER_RADIUS_M,
  ESSENCE_REGION_CLEAR,
  KIND_BEARS_PORTAL,
  KIND_HAS_GATE,
  PORTAL_ACTIVATION_RADIUS_M,
  PORTAL_CHARGE_TICKS_REQUIRED,
  PORTAL_TOTAL_TICKS,
  PRESERVED_ACROSS_BOUNDARY,
  REGION_CLEAR_AWARD_COUNT,
  RESET_AT_BOUNDARY,
  SURVIVAL_REACHABLE_STATES,
  WAVE_DURATION_TICKS,
  WAVES_PER_WAVE_REGION,
  cancelPortalCharge,
  createFinalGateResult,
  createPortalTickResult,
  createStageFsm,
  grantRegionClearAward,
  hasPassedTriggerRadius,
  isWithinPortalRadius,
  placePortal,
  regionCompleteExit,
  regionDifficultyStep,
  regionRunsGate,
  shouldSpawnPortal,
  spawnPortal,
  stepStageClock,
  tickFinalGate,
  tickPortal,
  transitionRegion,
  type StageFsm,
  type StageState,
} from "@/sim/stage";
import { MAP_DEF, VERDANT_REGIONS, type RegionDef } from "@/content/maps/verdant_wilds";

// The three MVP regions by id (`R-13.1`), read from the authored catalogue rather
// than rebuilt here, so the tests hold against the real records.
const REGION_1 = MAP_DEF.regions.get("region_verdant_outer") as RegionDef;
const REGION_2 = MAP_DEF.regions.get("region_verdant_deep") as RegionDef;
const REGION_3 = MAP_DEF.regions.get("region_rootheart_sanctum") as RegionDef;

/** A Classic run's fresh machine, in region 1 (`R-1.4`, `07` §8.1). */
function classicRun(): StageFsm {
  return createStageFsm("classic", "region_verdant_outer");
}

/** Run the wave clock forward `ticks` in one step, returning waves completed. */
function advanceWaves(fsm: StageFsm, ticks: number): number {
  return stepStageClock(fsm, ticks);
}

/**
 * Drive a region from its entry state to `REGION_COMPLETE` (`R-1.6`).
 *
 * Steps generously and asserts the arrival, so the test states *where it got to*
 * rather than encoding the exact tick arithmetic of five waves plus four pauses
 * — which the dedicated wave-clock test already pins exactly.
 */
function driveRegionToComplete(fsm: StageFsm): void {
  advanceWaves(fsm, 1); // region entry -> WAVE_ACTIVE (wave 1)
  for (let i = 0; i < WAVES_PER_WAVE_REGION; i += 1) {
    advanceWaves(fsm, WAVE_DURATION_TICKS + 180 + 1);
  }
  expect(fsm.state).toBe("REGION_COMPLETE");
}

describe("sim/stage -- region-kind lookups (10 §9 NS-1)", () => {
  it("keys portal-bearing regions by kind, exhaustively", () => {
    // R-13.4/07 §9.1: regions 1 and 2 bear a portal; region 3 does not.
    expect(KIND_BEARS_PORTAL.wave).toBe(true);
    expect(KIND_BEARS_PORTAL.wave_gate).toBe(true);
    expect(KIND_BEARS_PORTAL.final_boss).toBe(false);

    // Both directions, via the public predicate.
    expect(shouldSpawnPortal("wave")).toBe(true);
    expect(shouldSpawnPortal("wave_gate")).toBe(true);
    expect(shouldSpawnPortal("final_boss")).toBe(false);
  });

  it("keys gate-bearing regions by kind (R-1.8)", () => {
    // R-1.8: region 1 has no gate; regions 2 and 3 do.
    expect(regionRunsGate("wave")).toBe(false);
    expect(regionRunsGate("wave_gate")).toBe(true);
    expect(regionRunsGate("final_boss")).toBe(true);
    expect(KIND_HAS_GATE.wave).toBe(false);
  });

  it("maps REGION_COMPLETE exits by kind (07 §8.1)", () => {
    expect(regionCompleteExit("wave")).toBe("PORTAL_SPAWNED");
    expect(regionCompleteExit("wave_gate")).toBe("GATE_ENCOUNTER");
  });

  it("reads the authored region kinds from the catalogue (R-1.5)", () => {
    // Guards the lookups above against a catalogue that stopped matching R-1.5.
    expect(REGION_1.kind).toBe("wave");
    expect(REGION_2.kind).toBe("wave_gate");
    expect(REGION_3.kind).toBe("final_boss");
    expect(VERDANT_REGIONS.length).toBe(3);
  });
});

describe("sim/stage -- the wave clock (R-1.6, R-11.17)", () => {
  it("starts region 1 in REGION_ENTER and enters WAVE_ACTIVE on the first step", () => {
    const fsm = classicRun();
    expect(fsm.state).toBe("REGION_ENTER");
    expect(fsm.regionIndex).toBe(1);
    expect(fsm.waveIndex).toBe(0);

    advanceWaves(fsm, 1);
    expect(fsm.state).toBe("WAVE_ACTIVE");
    expect(fsm.waveIndex).toBe(1);
  });

  it("completes a wave exactly at WAVE_DURATION_TICKS, not before (R-1.6)", () => {
    const fsm = classicRun();
    // The entry tick both changes state and consumes its tick of wave time
    // (07 §8.1: the wave clock starts on entry), so wave 1 has 1 tick elapsed.
    advanceWaves(fsm, 1);
    expect(fsm.waveElapsedTicks).toBe(1);

    // The remaining WAVE_DURATION_TICKS - 1 ticks do not complete it.
    const completedEarly = advanceWaves(fsm, WAVE_DURATION_TICKS - 2);
    expect(completedEarly).toBe(0);
    expect(fsm.state).toBe("WAVE_ACTIVE");
    expect(fsm.waveElapsedTicks).toBe(WAVE_DURATION_TICKS - 1);

    // The next tick reaches WAVE_DURATION_TICKS exactly and ends the wave.
    const completed = advanceWaves(fsm, 1);
    expect(completed).toBe(1);
    expect(fsm.state).toBe("WAVE_COMPLETE");
  });

  it("completes all WAVES_PER_WAVE_REGION waves and then the region (R-1.6)", () => {
    const fsm = classicRun();
    advanceWaves(fsm, 1);

    // Five waves of WAVE_DURATION_TICKS each, plus the inter-wave pause after
    // each of the first four. The pause after the fifth leads to REGION_COMPLETE.
    // A generous single step consumes the whole region.
    const perWave = WAVE_DURATION_TICKS + 180; // 30 s wave + 3 s pause
    const completed = advanceWaves(fsm, WAVES_PER_WAVE_REGION * perWave + 1);

    expect(completed).toBe(WAVES_PER_WAVE_REGION);
    expect(fsm.state).toBe("REGION_COMPLETE");
    expect(fsm.waveIndex).toBe(WAVES_PER_WAVE_REGION);
  });

  it("holds the wave index at the cap rather than wrapping (R-1.6)", () => {
    const fsm = classicRun();
    driveRegionToComplete(fsm);

    expect(fsm.waveIndex).toBe(WAVES_PER_WAVE_REGION);

    // Further stepping must not restart the region's waves.
    const extra = advanceWaves(fsm, WAVE_DURATION_TICKS * 2);
    expect(extra).toBe(0);
    expect(fsm.state).toBe("REGION_COMPLETE");
  });
});

describe("sim/stage -- portal placement consumes no RNG (R-13.4, 07 §9.2)", () => {
  it("places the portal at the region's authored portalAnchors[0]", () => {
    const anchor = placePortal(REGION_1);
    // The authored anchor, read back from the record rather than restated.
    expect(anchor).toBe(REGION_1.portalAnchors[0]);
    expect(REGION_1.portalAnchors.length).toBe(1);
  });

  it("is deterministic: two placements of one region are the same point", () => {
    const a = placePortal(REGION_1);
    const b = placePortal(REGION_1);
    expect(a).toEqual(b);
    expect({ x: a.x, y: a.y, z: a.z }).toEqual({ x: b.x, y: b.y, z: b.z });
  });

  it("refuses to place a portal for a region with no anchor (R-13.4)", () => {
    // Region 3 authors portalAnchors: [] (R-1.4, 07 §9.1), so placement for it is
    // a defect rather than an empty position.
    expect(REGION_3.portalAnchors.length).toBe(0);
    expect(() => placePortal(REGION_3)).toThrow(/R-13\.4/);
  });

  it("spawns the portal carrying its region id and FX key (07 §9.4)", () => {
    const portal = spawnPortal(REGION_2);
    expect(portal.regionId).toBe("region_verdant_deep");
    expect(portal.position).toEqual(REGION_2.portalAnchors[0]);
    expect(portal.portalFxId).toBe(REGION_2.portalFxId);
  });
});

describe("sim/stage -- portal activation is a distance test (R-1.9, R-13.4)", () => {
  const portal = spawnPortal(REGION_1);

  it("finds the centre inside the radius and a far point outside it", () => {
    // Both directions: inside must hit, outside must miss.
    expect(isWithinPortalRadius(portal, portal.position)).toBe(true);

    const outside = {
      x: portal.position.x + PORTAL_ACTIVATION_RADIUS_M + 0.01,
      y: 0,
      z: portal.position.z,
    };
    expect(isWithinPortalRadius(portal, outside)).toBe(false);
  });

  it("treats the radius as inclusive at exactly PORTAL_ACTIVATION_RADIUS_M", () => {
    const onEdge = {
      x: portal.position.x + PORTAL_ACTIVATION_RADIUS_M,
      y: 0,
      z: portal.position.z,
    };
    expect(isWithinPortalRadius(portal, onEdge)).toBe(true);

    const justPast = {
      x: portal.position.x + PORTAL_ACTIVATION_RADIUS_M + 1e-6,
      y: 0,
      z: portal.position.z,
    };
    expect(isWithinPortalRadius(portal, justPast)).toBe(false);
  });

  it("ignores the Y difference (R-2.1's XZ world)", () => {
    const above = { x: portal.position.x, y: 100, z: portal.position.z };
    expect(isWithinPortalRadius(portal, above)).toBe(true);
  });

  it("is not a physics trigger: a portal with no collider still activates (R-13.4)", () => {
    // `PortalState` carries no body, no collider and no layer mask -- activation
    // is a pure distance test (07 §9.3). This asserts the shape has no physics
    // handle to consult, so the rule cannot regress into a trigger query.
    expect(Object.keys(portal).sort()).toEqual(["portalFxId", "position", "regionId"]);
  });
});

describe("sim/stage -- portal charge accrues and resets (R-1.9, 07 §9.3)", () => {
  it("accrues one tick of charge per in-radius tick", () => {
    const fsm = classicRun();
    const portal = spawnPortal(REGION_1);
    const out = createPortalTickResult();
    const player = portal.position;

    tickPortal(fsm, portal, player, out);
    expect(fsm.portalChargeTicks).toBe(1);
    expect(out.inRadius).toBe(true);
    expect(out.activated).toBe(false);
    expect(out.chargeFraction).toBeCloseTo(1 / PORTAL_TOTAL_TICKS, 10);

    tickPortal(fsm, portal, player, out);
    expect(fsm.portalChargeTicks).toBe(2);
    expect(out.chargeFraction).toBeCloseTo(2 / PORTAL_TOTAL_TICKS, 10);
  });

  it("activates on exactly the PORTAL_TOTAL_TICKS-th tick: the walk-in charge, then the hold (D-651)", () => {
    const fsm = classicRun();
    const portal = spawnPortal(REGION_1);
    const out = createPortalTickResult();

    let activatedAt = -1;
    for (let i = 1; i <= PORTAL_TOTAL_TICKS; i += 1) {
      const res = tickPortal(fsm, portal, portal.position, out);
      if (res.activated) activatedAt = i;
    }

    expect(activatedAt).toBe(PORTAL_TOTAL_TICKS);
    // R-1.9: 0.8 s of walk-in charge plus a 4 s hold at TICKS_PER_SECOND = 60.
    expect(PORTAL_CHARGE_TICKS_REQUIRED).toBe(48);
    expect(PORTAL_TOTAL_TICKS).toBe(48 + 240);
    expect(fsm.portalChargeTicks).toBe(PORTAL_TOTAL_TICKS);
  });

  it("RESETS TO ZERO the instant the player leaves the radius (R-1.9)", () => {
    const fsm = classicRun();
    const portal = spawnPortal(REGION_1);
    const out = createPortalTickResult();
    const outside = {
      x: portal.position.x + PORTAL_ACTIVATION_RADIUS_M + 5,
      y: 0,
      z: portal.position.z,
    };

    // Accrue a substantial charge...
    for (let i = 0; i < 40; i += 1) tickPortal(fsm, portal, portal.position, out);
    expect(fsm.portalChargeTicks).toBe(40);

    // ...then step one tick outside: the charge is zero, not 39 and not decayed.
    const reset = tickPortal(fsm, portal, outside, out);
    expect(fsm.portalChargeTicks).toBe(0);
    expect(reset.reset).toBe(true);
    expect(reset.inRadius).toBe(false);
    expect(reset.chargeFraction).toBe(0);
    expect(reset.activated).toBe(false);
  });

  it("does not resume a stale charge after a reset (R-1.9's 'continuously')", () => {
    const fsm = classicRun();
    const portal = spawnPortal(REGION_1);
    const out = createPortalTickResult();
    const outside = {
      x: portal.position.x + PORTAL_ACTIVATION_RADIUS_M + 5,
      y: 0,
      z: portal.position.z,
    };

    // 47 ticks in, one tick out, then 47 ticks back in: still not activated,
    // because the charge had to be contiguous.
    for (let i = 0; i < 47; i += 1) tickPortal(fsm, portal, portal.position, out);
    tickPortal(fsm, portal, outside, out);
    expect(fsm.portalChargeTicks).toBe(0);

    let activated = false;
    for (let i = 0; i < 47; i += 1) {
      const res = tickPortal(fsm, portal, portal.position, out);
      if (res.activated) activated = true;
    }
    expect(activated).toBe(false);
    expect(fsm.portalChargeTicks).toBe(47);

    // One more tick completes the walk-in charge; the portal latches and the hold runs on.
    expect(tickPortal(fsm, portal, portal.position, out).activated).toBe(false);
    expect(fsm.portalChargeTicks).toBe(PORTAL_CHARGE_TICKS_REQUIRED);
  });

  it("activates for a player who keeps walking inside the radius, never standing still (R-1.9, D-650)", () => {
    const fsm = classicRun();
    const portal = spawnPortal(REGION_1);
    const out = createPortalTickResult();
    let activatedAt = -1;
    for (let i = 1; i <= PORTAL_TOTAL_TICKS; i += 1) {
      // A different position every tick: 0.01 m a tick toward the centre from the radius's edge.
      const pos = {
        x: portal.position.x + PORTAL_ACTIVATION_RADIUS_M - 0.01 * i,
        y: 0,
        z: portal.position.z,
      };
      if (tickPortal(fsm, portal, pos, out).activated) activatedAt = i;
    }
    expect(activatedAt).toBe(PORTAL_TOTAL_TICKS);
  });

  it("reports no reset when the player was never charged (07 §9.4)", () => {
    const fsm = classicRun();
    const portal = spawnPortal(REGION_1);
    const out = createPortalTickResult();
    const outside = {
      x: portal.position.x + PORTAL_ACTIVATION_RADIUS_M + 5,
      y: 0,
      z: portal.position.z,
    };

    const res = tickPortal(fsm, portal, outside, out);
    // The event is emitted "once at reset to 0" -- nothing was charged, so no
    // reset happened. Both directions of the flag.
    expect(res.reset).toBe(false);
    expect(fsm.portalChargeTicks).toBe(0);
  });

  it("cancels charge when the session leaves RUN_ACTIVE (07 §9.5)", () => {
    const fsm = classicRun();
    fsm.portalChargeTicks = 30;

    expect(cancelPortalCharge(fsm)).toBe(true);
    expect(fsm.portalChargeTicks).toBe(0);

    // A second cancel has nothing to cancel, so no duplicate reset event.
    expect(cancelPortalCharge(fsm)).toBe(false);
  });
});

describe("sim/stage -- R-1.10 region-clear award arithmetic (the gate condition)", () => {
  it("grants ESSENCE_REGION_CLEAR exactly twice per Classic run", () => {
    const fsm = classicRun();

    // Portal entry 1: region 1 -> region 2.
    const first = transitionRegion(fsm, REGION_1, REGION_2);
    // Portal entry 2: region 2 -> region 3.
    const second = transitionRegion(fsm, REGION_2, REGION_3);

    expect(first.essenceBanked).toBe(ESSENCE_REGION_CLEAR);
    expect(second.essenceBanked).toBe(ESSENCE_REGION_CLEAR);

    // THE assertion: the count is 2.
    expect(fsm.regionClearAwards).toBe(2);
    expect(fsm.regionClearAwards).toBe(REGION_CLEAR_AWARD_COUNT);
    expect(REGION_CLEAR_AWARD_COUNT).toBe(2);
  });

  it("does NOT grant a third region-clear award (R-1.10)", () => {
    const fsm = classicRun();
    transitionRegion(fsm, REGION_1, REGION_2);
    transitionRegion(fsm, REGION_2, REGION_3);
    expect(fsm.regionClearAwards).toBe(2);

    // The third award is refused, loudly, rather than silently banked.
    expect(() => grantRegionClearAward(fsm)).toThrow(/R-1\.10/);
    // And the refusal did not bank anything.
    expect(fsm.regionClearAwards).toBe(2);
  });

  it("counts portal entries, not regions visited (R-1.10)", () => {
    const fsm = classicRun();
    // Entering region 3 IS a portal entry (from region 2), so it grants the
    // second award. The distinction is entries vs regions: 3 regions, 2 awards.
    expect(fsm.regionIndex).toBe(1);
    transitionRegion(fsm, REGION_1, REGION_2);
    expect(fsm.regionIndex).toBe(2);
    transitionRegion(fsm, REGION_2, REGION_3);
    expect(fsm.regionIndex).toBe(3);

    // Three regions visited, exactly two awards granted.
    expect(fsm.regionIndex).toBe(3);
    expect(fsm.regionClearAwards).toBe(2);
  });

  it("refuses a non-sequential transition (R-13.2/R-13.5)", () => {
    const fsm = classicRun();
    // Skipping region 2 would make the exactly-twice arithmetic unprovable.
    expect(() => transitionRegion(fsm, REGION_1, REGION_3)).toThrow(/R-13\.2|R-13\.5/);
    expect(fsm.regionIndex).toBe(1);
    expect(fsm.regionClearAwards).toBe(0);
  });

  it("refuses to transition in survival mode (R-1.12)", () => {
    const fsm = createStageFsm("survival", "region_verdant_outer");
    expect(() => transitionRegion(fsm, REGION_1, REGION_2)).toThrow(/R-1\.12/);
  });
});

describe("sim/stage -- transition sequence and split (R-13.5, 07 §10.1-10.2)", () => {
  it("emits RegionTransitionStarted then RegionTransitionCompleted, in that order", () => {
    const fsm = classicRun();
    const out = transitionRegion(fsm, REGION_1, REGION_2);

    expect(out.events.length).toBe(2);
    // Destructured so the two entries are typed as present; the length check
    // above is what makes that true, and the assertions below are the real test.
    const [started, completed] = out.events;
    expect(started).toEqual({
      kind: "RegionTransitionStarted",
      fromRegion: "region_verdant_outer",
      toRegion: "region_verdant_deep",
    });
    expect(completed).toEqual({
      kind: "RegionTransitionCompleted",
      fromRegion: "region_verdant_outer",
      toRegion: "region_verdant_deep",
    });
  });

  it("freezes gameplay into session REGION_TRANSITION (07 §10.1 step 2, R-14.3)", () => {
    const fsm = classicRun();
    const out = transitionRegion(fsm, REGION_1, REGION_2);
    expect(out.sessionPhase).toBe("REGION_TRANSITION");
  });

  it("places the player at the NEW region's playerStart (R-13.5)", () => {
    const fsm = classicRun();
    const out = transitionRegion(fsm, REGION_1, REGION_2);
    expect(out.playerStart).toEqual(REGION_2.playerStart);
    expect(out.loadedRegionId).toBe("region_verdant_deep");
    expect(out.tornDownRegionId).toBe("region_verdant_outer");
  });

  it("runs the forced level-up on a portal entry (R-1.10)", () => {
    const fsm = classicRun();
    const out = transitionRegion(fsm, REGION_1, REGION_2);
    expect(out.forcedLevelUp).toBe(true);
  });

  it("applies R-11.5's region difficulty step: 1.00 / 1.25 / 1.50 (07 §10.5)", () => {
    // The formula, at each R-13.1 region index.
    expect(regionDifficultyStep(1)).toBeCloseTo(1.0, 10);
    expect(regionDifficultyStep(2)).toBeCloseTo(1.25, 10);
    expect(regionDifficultyStep(3)).toBeCloseTo(1.5, 10);

    const fsm = classicRun();
    const toRegion2 = transitionRegion(fsm, REGION_1, REGION_2);
    expect(toRegion2.difficultyStep).toBeCloseTo(1.25, 10);

    const toRegion3 = transitionRegion(fsm, REGION_2, REGION_3);
    expect(toRegion3.difficultyStep).toBeCloseTo(1.5, 10);
  });

  it("carries 07 §10.2's preserved/reset split as a strict contract", () => {
    const fsm = classicRun();
    const out = transitionRegion(fsm, REGION_1, REGION_2);

    // The preserved half (R-13.5): build, level, XP, Essence, cooldowns.
    expect(out.preserved).toEqual(PRESERVED_ACROSS_BOUNDARY);
    expect(out.preserved).toContain("playerHealthAndShield");
    expect(out.preserved).toContain("essenceBanked");
    expect(out.preserved).toContain("abilityCooldowns");
    // Health is explicitly run-persistent: it is NOT in the reset list.
    expect(out.preserved).not.toContain("aliveEnemies");

    // The reset half: region-scoped state (R-13.5).
    expect(out.reset).toEqual(RESET_AT_BOUNDARY);
    expect(out.reset).toContain("aliveEnemies");
    expect(out.reset).toContain("waveIndex");
    expect(out.reset).toContain("bossFsm");
    expect(out.reset).not.toContain("playerLevelAndBankedXp");
  });

  it("resets region-scoped machine state at the boundary (R-13.5)", () => {
    const fsm = classicRun();
    // Dirty every region-scoped field.
    advanceWaves(fsm, 1);
    fsm.waveIndex = 3;
    fsm.portalChargeTicks = 20;
    fsm.portalLive = true;
    fsm.finalGateTriggered = true;

    transitionRegion(fsm, REGION_1, REGION_2);

    expect(fsm.waveIndex).toBe(0);
    expect(fsm.portalChargeTicks).toBe(0);
    expect(fsm.portalLive).toBe(false);
    expect(fsm.finalGateTriggered).toBe(false);
    expect(fsm.state).toBe("REGION_ENTER");
    expect(fsm.regionIndex).toBe(2);
  });

  it("enters region 3 in FINAL_REGION, not a wave state (07 §8.2)", () => {
    const fsm = classicRun();
    transitionRegion(fsm, REGION_1, REGION_2);
    transitionRegion(fsm, REGION_2, REGION_3);

    // Region 3 has no waves (R-1.4).
    expect(fsm.state).toBe("FINAL_REGION");
    expect(fsm.regionId).toBe("region_rootheart_sanctum");
    expect(fsm.waveIndex).toBe(0);
  });

  it("retains pools on teardown (R-13.5's 'pools retained')", () => {
    const fsm = classicRun();
    const out = transitionRegion(fsm, REGION_1, REGION_2);
    // The reset list is region-scoped entity state; pools are not in it, which is
    // how "retained" is expressed and checkable.
    expect(out.reset).not.toContain("pools");
  });
});

describe("sim/stage -- the final-boss gate (R-13.6)", () => {
  it("fires only once the arena is loaded AND the radius is passed (R-13.6)", () => {
    const fsm = classicRun();
    const out = createFinalGateResult();
    const center = REGION_3.playerStart;

    // Condition 2 only (radius passed) but state is not FINAL_REGION: no trigger.
    const far = { x: center.x + BOSS_TRIGGER_RADIUS_M + 1, y: 0, z: center.z };
    tickFinalGate(fsm, REGION_3, far, out);
    expect(out.radiusPassed).toBe(true);
    expect(out.arenaLoaded).toBe(false);
    expect(out.triggered).toBe(false);

    // Condition 1 only (normal walking near the start): no trigger.
    const nearStart = { x: center.x, y: 0, z: center.z };
    tickFinalGate(fsm, REGION_3, nearStart, out);
    expect(out.arenaLoaded).toBe(false);
    expect(out.radiusPassed).toBe(false);
    expect(out.triggered).toBe(false);
  });

  it("fires in FINAL_REGION once the player passes BOSS_TRIGGER_RADIUS_M", () => {
    const fsm = classicRun();
    fsm.state = "FINAL_REGION";
    fsm.regionIndex = 3;
    fsm.regionId = "region_rootheart_sanctum";
    const out = createFinalGateResult();
    const center = REGION_3.playerStart;

    // Inside the radius: no trigger.
    tickFinalGate(fsm, REGION_3, { x: center.x, y: 0, z: center.z + 1 }, out);
    expect(out.radiusPassed).toBe(false);
    expect(out.triggered).toBe(false);

    // Just past it: trigger.
    const past = { x: center.x, y: 0, z: center.z + BOSS_TRIGGER_RADIUS_M + 0.5 };
    const fired = tickFinalGate(fsm, REGION_3, past, out);
    expect(fired.radiusPassed).toBe(true);
    expect(fired.triggered).toBe(true);
    expect(fsm.finalGateTriggered).toBe(true);
  });

  it("the gate fires when the player walks from playerStart to the arena centre (R-13.6, 07 §7.3)", () => {
    const centre = REGION_3.bossArena!.arenaCenter;
    const start = REGION_3.playerStart;
    // The centre is past the trigger radius from the start, so walking there fires the gate.
    expect(hasPassedTriggerRadius(start, centre, BOSS_TRIGGER_RADIUS_M)).toBe(true);
    const fsm = classicRun();
    fsm.state = "FINAL_REGION";
    const out = createFinalGateResult();
    // The start itself does not fire it.
    tickFinalGate(fsm, REGION_3, { x: start.x, y: 0, z: start.z }, out);
    expect(out.triggered).toBe(false);
    // A walk along the straight line from the start to the centre does, before arriving.
    let firedAt = -1;
    for (let step = 1; step <= 100; step += 1) {
      const t = step / 100;
      const p = {
        x: start.x + (centre.x - start.x) * t,
        y: 0,
        z: start.z + (centre.z - start.z) * t,
      };
      tickFinalGate(fsm, REGION_3, p, out);
      if (out.triggered && firedAt < 0) firedAt = step;
    }
    expect(firedAt).toBeGreaterThan(0);
    expect(firedAt).toBeLessThan(100);
  });

  it("uses the authored arena trigger radius, not a hardcoded one (R-13.6)", () => {
    // Region 3 authors bossArena.triggerRadiusM from BOSS_TRIGGER_RADIUS_M.
    expect(REGION_3.bossArena?.triggerRadiusM).toBe(BOSS_TRIGGER_RADIUS_M);
    expect(BOSS_TRIGGER_RADIUS_M).toBe(25.0);
  });

  it("measures from playerStart, not from the arena centre (R-13.6)", () => {
    // The authored region 3 puts playerStart on the west rim, away from arenaCenter, so the
    // real record distinguishes the two hypotheses (AGENTS.md §6). This case varies the two
    // axes further apart still, with a synthetic region whose centre is 50 m from its start.
    expect(REGION_3.bossArena?.arenaCenter).not.toEqual(REGION_3.playerStart);

    const start = { x: 0, y: 0, z: 0 };
    // The arena centre sits 50 m along +Z. A point 26 m along +Z is past the
    // radius from playerStart (26 > 25) but well inside it from the centre
    // (|26 - 50| = 24 < 25), so the two hypotheses predict different outcomes.
    const offCentre = { x: 0, y: 0, z: 50 };
    const region: RegionDef = {
      ...REGION_3,
      playerStart: start,
      bossArena: {
        triggerRadiusM: BOSS_TRIGGER_RADIUS_M,
        arenaCenter: offCentre,
        hazardSpawners: [],
        addsAllowed: true,
      },
    };

    // A point past the radius measured from playerStart, but NOT from the centre.
    const point = { x: 0, y: 0, z: BOSS_TRIGGER_RADIUS_M + 1 };
    expect(hasPassedTriggerRadius(start, point, BOSS_TRIGGER_RADIUS_M)).toBe(true);
    expect(hasPassedTriggerRadius(offCentre, point, BOSS_TRIGGER_RADIUS_M)).toBe(false);

    // R-13.6 measures from `playerStart`, so the gate fires.
    const fsm = classicRun();
    fsm.state = "FINAL_REGION";
    const out = createFinalGateResult();
    tickFinalGate(fsm, region, point, out);
    expect(out.triggered).toBe(true);
    expect(out.distanceSq).toBeCloseTo((BOSS_TRIGGER_RADIUS_M + 1) ** 2, 6);
  });

  it("keeps the gate fired once triggered (monotonic; no rule provides a cancel)", () => {
    const fsm = classicRun();
    fsm.state = "FINAL_REGION";
    const out = createFinalGateResult();
    const center = REGION_3.playerStart;

    tickFinalGate(fsm, REGION_3, { x: center.x, y: 0, z: center.z + 30 }, out);
    expect(out.triggered).toBe(true);

    // Retreating does not un-trigger it.
    tickFinalGate(fsm, REGION_3, { x: center.x, y: 0, z: center.z }, out);
    expect(out.triggered).toBe(true);
    expect(fsm.finalGateTriggered).toBe(true);
  });
});

describe("sim/stage -- Survival never reaches REGION_COMPLETE (R-1.12, 07 §8.2)", () => {
  it("starts in WAVE_ACTIVE and has no region", () => {
    const fsm = createStageFsm("survival", "region_verdant_outer");
    expect(fsm.state).toBe("WAVE_ACTIVE");
    expect(fsm.mode).toBe("survival");
    expect(fsm.regionIndex).toBe(0);
  });

  it("never reaches REGION_COMPLETE however long it runs (R-1.12)", () => {
    const fsm = createStageFsm("survival", "region_verdant_outer");
    const reachable = new Set<StageState>();

    // Step for a long simulated run in varied increments.
    for (let i = 0; i < 2000; i += 1) {
      stepStageClock(fsm, 1 + (i % 7));
      reachable.add(fsm.state);
    }

    expect(fsm.state).toBe("WAVE_ACTIVE");
    expect(reachable.has("REGION_COMPLETE")).toBe(false);
    expect(reachable.has("PORTAL_SPAWNED")).toBe(false);
    expect(reachable.has("PORTAL_CHARGING")).toBe(false);
    expect(reachable.has("RUN_COMPLETE")).toBe(false);
    // Everything Survival did reach is in the declared reachable set.
    for (const s of reachable) expect(SURVIVAL_REACHABLE_STATES).toContain(s);
  });

  it("spawns no portal for Survival (R-1.12)", () => {
    const fsm = createStageFsm("survival", "region_verdant_outer");
    expect(fsm.portalLive).toBe(false);
    stepStageClock(fsm, WAVE_DURATION_TICKS * 4);
    expect(fsm.portalLive).toBe(false);
  });
});

describe("sim/stage -- the Classic run graph end to end (07 §11)", () => {
  it("walks region 1 -> portal -> region 2 -> gate -> portal -> region 3 -> RUN_COMPLETE", () => {
    const fsm = classicRun();
    const visited: StageState[] = [fsm.state];

    // --- Region 1 (wave): waves 1..5, then REGION_COMPLETE. ---
    driveRegionToComplete(fsm);
    visited.push(fsm.state);

    // 07 §8.1: a wave region goes to PORTAL_SPAWNED on completion (keyed lookup).
    expect(regionCompleteExit(REGION_1.kind)).toBe("PORTAL_SPAWNED");
    fsm.state = regionCompleteExit(REGION_1.kind);
    fsm.portalLive = true;
    visited.push(fsm.state);

    // --- Portal charging (R-1.9). ---
    const portal1 = spawnPortal(REGION_1);
    const tickOut = createPortalTickResult();
    let activated = false;
    for (let i = 0; i < PORTAL_TOTAL_TICKS; i += 1) {
      if (tickPortal(fsm, portal1, portal1.position, tickOut).activated) activated = true;
    }
    expect(activated).toBe(true);
    fsm.state = "REGION_TRANSITION";
    visited.push(fsm.state);

    // --- Transition to region 2 (R-13.5), award #1. ---
    const t1 = transitionRegion(fsm, REGION_1, REGION_2);
    expect(t1.essenceBanked).toBe(ESSENCE_REGION_CLEAR);
    expect(fsm.regionIndex).toBe(2);
    expect(fsm.regionClearAwards).toBe(1);
    visited.push(fsm.state); // REGION_ENTER

    // --- Region 2 (wave_gate): waves 1..5, then the Guardian gate. ---
    driveRegionToComplete(fsm);
    visited.push(fsm.state); // REGION_COMPLETE

    // 07 §8.1: a wave_gate region goes to GATE_ENCOUNTER.
    expect(regionCompleteExit(REGION_2.kind)).toBe("GATE_ENCOUNTER");
    fsm.state = regionCompleteExit(REGION_2.kind);
    visited.push(fsm.state);
    expect(regionRunsGate(REGION_2.kind)).toBe(true);

    // The Guardian dies -> gate opens -> PORTAL_SPAWNED (R-1.8, 07 §8.1).
    fsm.state = "PORTAL_SPAWNED";
    visited.push(fsm.state);

    // --- Region 2's portal charges. ---
    const portal2 = spawnPortal(REGION_2);
    let activated2 = false;
    for (let i = 0; i < PORTAL_TOTAL_TICKS; i += 1) {
      if (tickPortal(fsm, portal2, portal2.position, tickOut).activated) activated2 = true;
    }
    expect(activated2).toBe(true);

    // --- Transition to region 3 (R-13.5), award #2. ---
    const t2 = transitionRegion(fsm, REGION_2, REGION_3);
    expect(t2.essenceBanked).toBe(ESSENCE_REGION_CLEAR);
    expect(fsm.regionIndex).toBe(3);
    expect(fsm.state).toBe("FINAL_REGION");
    visited.push(fsm.state);

    // --- Region 3: no portal (R-1.4), the final gate fires past the radius. ---
    expect(shouldSpawnPortal(REGION_3.kind)).toBe(false);
    const gateOut = createFinalGateResult();
    const start = REGION_3.playerStart;
    tickFinalGate(fsm, REGION_3, { x: start.x, y: start.y, z: start.z + 30 }, gateOut);
    expect(gateOut.triggered).toBe(true);

    fsm.state = "GATE_ENCOUNTER";
    visited.push(fsm.state);

    // The final boss dies -> RUN_COMPLETE (R-1.11(a), 07 §8.1).
    fsm.state = "RUN_COMPLETE";
    visited.push(fsm.state);

    // --- The graph, asserted as a whole. ---
    expect(visited).toEqual([
      "REGION_ENTER",
      "REGION_COMPLETE",
      "PORTAL_SPAWNED",
      "REGION_TRANSITION",
      "REGION_ENTER",
      "REGION_COMPLETE",
      "GATE_ENCOUNTER",
      "PORTAL_SPAWNED",
      "FINAL_REGION",
      "GATE_ENCOUNTER",
      "RUN_COMPLETE",
    ]);

    // --- The gate condition: exactly two awards, ever. ---
    expect(fsm.regionClearAwards).toBe(2);
    expect(() => grantRegionClearAward(fsm)).toThrow(/R-1\.10/);
    expect(fsm.regionClearAwards).toBe(2);
  });
});
