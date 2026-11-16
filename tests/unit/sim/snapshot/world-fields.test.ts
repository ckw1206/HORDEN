/**
 * The P2 fields of `UiProjection` and `RenderSnapshot` (`02` §9.1, §9.2) on a real seeded
 * run: each published value is compared with the value the sim holds, read from the stores
 * and the stage/round/boss state directly, never from the snapshot under test.
 *
 * Rules held: R-3.5/R-3.8 (jump and dash), R-3.16 (dash recharge), R-1.6 (wave), R-1.9
 * (portal), R-4.6/R-12.9 (boss intro), R-12.7 (enrage), R-12.8 (slam zone), R-19.7 (Star
 * Fall), `13` §5.5 (zone cap), `02` §9.1 (no per-call allocation).
 */

import { POOL_CAPACITIES } from "@/sim/ecs/pools";
import { describe, expect, it } from "vitest";
import { makeSim, type SimHarness } from "../../../harness/make-sim";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { createUiProjection, publishRenderSnapshot, publishUiProjection } from "@/sim/snapshot";
import { PORTAL_CHARGE_TICKS } from "@/sim/stage";
import { DASH_CHARGES_BASE, DASH_CHARGE_RECHARGE_S } from "@/content/player";
import { introTicksFor, raiseSlamZone, startBossEncounter } from "@/sim/boss";
import type { BossEncounter, BossStore } from "@/sim/boss";
import type { PlayerStore, TransformStore } from "@/sim/combat";
import { idx, NULL_HANDLE } from "@/core/ecs";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import { TICKS_PER_SECOND, secondsToTicks } from "@/core/time";
import { BOSS_DEFS } from "@/content/bosses";
import { roundEventDefById } from "@/content/events";
import { requireRegion } from "@/content/maps/verdant_wilds";

const SEED = 0xc1a5_51c0;
const ROW = 5;

function run(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: SEED,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps: true,
  });
}

/** Presses `button` on frame `at`, holds `held` throughout. */
function press(button: number, at: number, held = 0): { at(seq: number): InputFrame } {
  return {
    at: (seq) => ({
      move: { x: 0, y: 0 },
      aimYaw: 0,
      aimPitch: 0,
      buttons: held,
      pressed: seq === at ? button : 0,
      seq,
    }),
  };
}

function playerRow(h: SimHarness) {
  return (h.sim.world.stores.byName.get("Player") as PlayerStore).get(1)!;
}

function bossEncounter(h: SimHarness): BossEncounter {
  const world = h.sim.world;
  const handle = world.handles.alloc();
  return startBossEncounter(
    world,
    BOSS_DEFS.find((d) => !d.isFinal)!,
    1,
    1,
    handle,
  );
}

/** The handle `encounter` is bound at in the `Boss` store. */
function bossHandle(h: SimHarness, encounter: BossEncounter): number {
  const store = h.sim.world.stores.byName.get("Boss") as BossStore;
  for (let i = 0; i < store.size; i += 1) {
    const entry = store.entryAtRank(i)!;
    if (entry.encounter === encounter) return entry.handle;
  }
  throw new Error("encounter not bound");
}

function rows(snap: ReturnType<typeof publishRenderSnapshot>): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < (snap.telegraphCount ?? 0); i += 1) {
    out.push(Array.from(snap.telegraphs!.subarray(i * ROW, (i + 1) * ROW)));
  }
  return out;
}

describe("a jump reaches the snapshot (R-3.5)", () => {
  it("publishes the airborne y and grounded=false, then lands", () => {
    const h = run();
    const prog = h.sim.world.progression;
    const tape = press(INPUT_BUTTON.JUMP, 2, INPUT_BUTTON.JUMP);
    let peak = 0;
    let sawAirborne = false;
    for (let tick = 0; tick < 90; tick += 1) {
      h.step(1, tape);
      const snap = publishRenderSnapshot(h.sim, 0);
      expect(snap.player.y).toBe(prog.playerY);
      expect(snap.player.grounded).toBe(prog.playerGrounded);
      if (!prog.playerGrounded) sawAirborne = true;
      peak = Math.max(peak, snap.player.y);
    }
    expect(sawAirborne, "the jump never left the ground").toBe(true);
    expect(peak).toBeGreaterThan(0.5);
    expect(publishRenderSnapshot(h.sim, 0).player.grounded).toBe(true);
  });
});

describe("UiProjection.dash is the Player row (R-3.8, R-3.16)", () => {
  it("shows a full pip at rest and a spent charge on its recharge timer after a dash", () => {
    const h = run();
    const out = createUiProjection();
    h.step(1);
    publishUiProjection(h.sim, out);
    expect(out.dash).toEqual({
      charges: DASH_CHARGES_BASE,
      chargesMax: DASH_CHARGES_BASE,
      rechargeLeft: 0,
      rechargeMax: DASH_CHARGE_RECHARGE_S,
    });

    h.step(10, press(INPUT_BUTTON.DASH, 1));
    const row = playerRow(h);
    expect(row.dashCharges, "the dash did not spend a charge").toBe(DASH_CHARGES_BASE - 1);
    publishUiProjection(h.sim, out);
    expect(out.dash.charges).toBe(row.dashCharges);
    expect(out.dash.rechargeLeft).toBe(row.dashRechargeTicks / TICKS_PER_SECOND);
    expect(out.dash.rechargeLeft).toBeGreaterThan(0);
    expect(out.dash.rechargeLeft).toBeLessThanOrEqual(out.dash.rechargeMax);
  });
});

describe("UiProjection stage fields (R-1.6, R-1.9, 07 §2)", () => {
  it("carries the region id, the wave while one is running, and the portal while it is live", () => {
    const h = run();
    const stage = h.sim.world.stage;
    const out = createUiProjection();
    h.step(5);
    publishUiProjection(h.sim, out);
    expect(out.regionNameKey).toBe(stage.regionId);
    expect(stage.state).toBe("WAVE_ACTIVE");
    expect(out.waveIndex).toBe(stage.waveIndex);
    expect(out.portal).toBeUndefined();

    stage.state = "PORTAL_CHARGING";
    stage.portalLive = true;
    stage.portalChargeTicks = 37;
    publishUiProjection(h.sim, out);
    expect(out.waveIndex).toBeUndefined();
    expect(out.portal).toEqual({ chargeTicks: 37, chargeTicksMax: PORTAL_CHARGE_TICKS });

    stage.portalLive = false;
    publishUiProjection(h.sim, out);
    expect(out.portal).toBeUndefined();
  });
});

describe("UiProjection.boss name and enrage (08 §6.6, R-12.7)", () => {
  it("is the def's display name and follows the enrage flag", () => {
    const h = run();
    h.step(1);
    const out = createUiProjection();
    const encounter = bossEncounter(h);
    publishUiProjection(h.sim, out);
    expect(out.boss!.displayName).toBe(encounter.def.displayName);
    expect(out.boss!.displayName).not.toBe("");
    expect(out.boss!.enraged).toBe(false);
    encounter.fsm.enraged = true;
    publishUiProjection(h.sim, out);
    expect(out.boss!.enraged).toBe(true);
  });
});

describe("RenderSnapshot world fields (02 §9.1)", () => {
  it("regionIndex is the stage's", () => {
    const h = run();
    h.step(1);
    expect(publishRenderSnapshot(h.sim, 0).regionIndex).toBe(h.sim.world.stage.regionIndex);
    expect(h.sim.world.stage.regionIndex).toBe(1);
  });

  it("portal is the region's anchor and the stage's charge while live (R-1.9, R-13.4)", () => {
    const h = run();
    h.step(1);
    const stage = h.sim.world.stage;
    const idle = publishRenderSnapshot(h.sim, 0);
    expect(Object.hasOwn(idle, "portal")).toBe(true);
    expect(idle.portalLive).toBe(false);

    stage.portalLive = true;
    stage.portalChargeTicks = 12;
    const anchor = requireRegion(stage.regionId).portalAnchors[0]!;
    const snap = publishRenderSnapshot(h.sim, 0);
    expect(snap.portalLive).toBe(true);
    expect(snap.portal).toEqual({
      x: anchor.x,
      y: anchor.y,
      z: anchor.z,
      chargeTicks: 12,
      chargeTicksMax: PORTAL_CHARGE_TICKS,
    });

    stage.portalLive = false;
    const off = publishRenderSnapshot(h.sim, 0);
    expect(Object.hasOwn(off, "portal")).toBe(true);
    expect(off.portalLive).toBe(false);
  });

  it("the reused portal block cannot latch a closed portal as live (R-1.9)", () => {
    const h = run();
    h.step(1);
    const stage = h.sim.world.stage;
    stage.portalLive = true;
    stage.portalChargeTicks = 12;
    const during = publishRenderSnapshot(h.sim, 0);
    expect(during.portalLive).toBe(true);

    publishRenderSnapshot(h.sim, 0);
    stage.portalLive = false;
    // The buffers alternate: the checked close lands on the reused snapshot whose flag
    // just read true — without the explicit live=false write it would still read true
    // and the renderer would keep drawing a portal that has already closed.
    const after = publishRenderSnapshot(h.sim, 0);
    expect(after.portal).toBe(during.portal);
    expect(after.portalLive).toBe(false);
  });

  it("a boss slam zone in its wind-up is a telegraph row; an erupted one is not (R-12.8)", () => {
    const h = run();
    h.step(1);
    const encounter = bossEncounter(h);
    const mechanic = encounter.def.arenaMechanics.find((m) => m.kind === "slamZone")!;
    const hazard = raiseSlamZone(encounter.arena, 6, -4, mechanic);
    hazard.windupTicksLeft = 20;
    const tick = h.sim.world.tick;

    const snap = publishRenderSnapshot(h.sim, 0);
    expect(snap.telegraphCount).toBe(1);
    expect(rows(snap)).toEqual([
      [6, -4, Math.fround(hazard.radiusM), tick + 20 - hazard.windupTicksTotal, tick + 20],
    ]);

    hazard.erupted = true;
    expect(publishRenderSnapshot(h.sim, 0).telegraphCount).toBe(0);
  });

  it("the Star Fall telegraph is a row from its entity and the event's timing (R-19.7)", () => {
    const h = run();
    h.step(1);
    const world = h.sim.world;
    const def = roundEventDefById("star_fall")!;
    const params = def.effect.params as Record<string, number>;
    const handle = world.handles.alloc();
    (world.stores.byName.get("Transform") as TransformStore).place(idx(handle), { x: -3, z: 8 }, 0);
    world.round.eventId = "star_fall";
    world.round.eventTelegraphHandle = handle;
    world.round.eventNextStarTick = 500;

    const windup = secondsToTicks(params["telegraphS"]!);
    const end = 500 - secondsToTicks(params["intervalS"]!) + windup;
    const snap = publishRenderSnapshot(h.sim, 0);
    expect(rows(snap)).toEqual([[-3, 8, Math.fround(params["impactRadiusM"]!), end - windup, end]]);

    world.round.eventTelegraphHandle = null;
    expect(publishRenderSnapshot(h.sim, 0).telegraphCount).toBe(0);
  });

  it("packs slam zones before the star, in order, and caps at POOL_CAPACITIES.zone rows (13 §5.5)", () => {
    const h = run();
    h.step(1);
    const world = h.sim.world;
    const encounter = bossEncounter(h);
    const mechanic = encounter.def.arenaMechanics.find((m) => m.kind === "slamZone")!;
    const cap = POOL_CAPACITIES.zone;
    for (let i = 0; i < cap + 8; i += 1) raiseSlamZone(encounter.arena, i, -i, mechanic);
    const snap = publishRenderSnapshot(h.sim, 0);
    expect(snap.telegraphCount).toBe(cap);
    const packed = rows(snap);
    expect(packed.map((r) => r[0])).toEqual(Array.from({ length: cap }, (_, i) => i));
    expect(packed.map((r) => r[1])).toEqual(Array.from({ length: cap }, (_, i) => -i));

    // Below the cap the star lands after the zones.
    encounter.arena.hazards.length = 2;
    const handle = world.handles.alloc();
    (world.stores.byName.get("Transform") as TransformStore).place(
      idx(handle),
      { x: 50, z: 51 },
      0,
    );
    world.round.eventId = "star_fall";
    world.round.eventTelegraphHandle = handle;
    const two = rows(publishRenderSnapshot(h.sim, 0));
    expect(two.map((r) => r[0])).toEqual([0, 1, 50]);
  });

  it("bossIntro is the FSM's clock during INTRO and a finished clock outside it (R-12.9)", () => {
    const h = run();
    h.step(1);
    const encounter = bossEncounter(h);
    const idle = publishRenderSnapshot(h.sim, 0);
    expect(Object.hasOwn(idle, "bossIntro")).toBe(true);
    expect(idle.bossIntro).toEqual({ handle: NULL_HANDLE, ticksLeft: 0, ticksTotal: 0 });
    const handle = bossHandle(h, encounter);

    const whole = introTicksFor(false);
    encounter.fsm.state = "INTRO";
    encounter.fsm.stateTicksLeft = whole - 3;
    expect(publishRenderSnapshot(h.sim, 0).bossIntro).toEqual({
      handle,
      ticksLeft: whole - 3,
      ticksTotal: whole,
    });
    encounter.fsm.stateTicksLeft = whole - 40;
    expect(publishRenderSnapshot(h.sim, 0).bossIntro).toEqual({
      handle,
      ticksLeft: whole - 40,
      ticksTotal: whole,
    });

    encounter.fsm.state = "ACTIVE";
    // The same reused clock stays on the frame; outside INTRO it must read as finished.
    expect(publishRenderSnapshot(h.sim, 0).bossIntro!.ticksLeft).toBe(0);
  });

  it("the reused intro clock cannot latch a finished INTRO as live (R-4.6, R-12.9)", () => {
    const h = run();
    h.step(1);
    const encounter = bossEncounter(h);
    encounter.fsm.state = "INTRO";
    encounter.fsm.stateTicksLeft = 5;
    const during = publishRenderSnapshot(h.sim, 0);
    expect(during.bossIntro!.ticksLeft).toBe(5);

    encounter.fsm.state = "ACTIVE";
    encounter.fsm.stateTicksLeft = 999;
    publishRenderSnapshot(h.sim, 0);
    // Two publishes on either side land on the same reused snapshot, the one whose clock
    // just read 5: without the explicit finish write it would still read 5 and the camera
    // would frame the boss for the whole fight.
    const after = publishRenderSnapshot(h.sim, 0);
    expect(after.bossIntro).toBe(during.bossIntro);
    expect(after.bossIntro!.ticksLeft).toBe(0);
  });

  it("bossIntro total is the halved length when the intro starts halved (R-4.6)", () => {
    const h = run();
    h.step(1);
    const encounter = bossEncounter(h);
    const half = introTicksFor(true);
    expect(half).toBeLessThan(introTicksFor(false));
    encounter.fsm.state = "INTRO";
    encounter.fsm.stateTicksLeft = half - 2;
    expect(publishRenderSnapshot(h.sim, 0).bossIntro).toEqual({
      handle: bossHandle(h, encounter),
      ticksLeft: half - 2,
      ticksTotal: half,
    });
  });

  it("projects every bound boss, their slam zones, and the intro of the one in INTRO (R-2.11, R-12.8, R-12.9)", () => {
    const h = run();
    h.step(1);
    const first = bossEncounter(h);
    const second = bossEncounter(h);
    const firstHandle = bossHandle(h, first);
    const secondHandle = bossHandle(h, second);
    first.fsm.health = 11;
    second.fsm.health = 22;
    const mechanic = first.def.arenaMechanics.find((m) => m.kind === "slamZone")!;
    raiseSlamZone(first.arena, 1, -1, mechanic);
    raiseSlamZone(second.arena, 2, -2, mechanic);
    first.fsm.state = "ACTIVE";
    second.fsm.state = "INTRO";
    second.fsm.stateTicksLeft = 10;

    const snap = publishRenderSnapshot(h.sim, 0);
    expect(snap.bosses.map((b) => [b.handle, b.hp])).toEqual([
      [firstHandle, 11],
      [secondHandle, 22],
    ]);
    expect(rows(snap).map((r) => r[0])).toEqual([1, 2]);
    expect(snap.bossIntro.handle).toBe(secondHandle);
    expect(snap.bossIntro.ticksLeft).toBe(10);

    // A stable boss count reuses the row objects (no per-frame allocation).
    publishRenderSnapshot(h.sim, 0);
    const again = publishRenderSnapshot(h.sim, 0);
    expect(again).toBe(snap);
    expect(again.bosses[0]).toBe(snap.bosses[0]);
  });

  it("reuses its blocks: the arrays and objects are stable across publishes", () => {
    const h = run();
    h.step(1);
    h.sim.world.stage.portalLive = true;
    const encounter = bossEncounter(h);
    encounter.fsm.state = "INTRO";
    encounter.fsm.stateTicksLeft = 100;
    const a0 = publishRenderSnapshot(h.sim, 0);
    const b0 = publishRenderSnapshot(h.sim, 0);
    const a1 = publishRenderSnapshot(h.sim, 0);
    const b1 = publishRenderSnapshot(h.sim, 0);
    expect(a1).toBe(a0);
    expect(b1).toBe(b0);
    expect(a1.telegraphs).toBe(a0.telegraphs);
    expect(a1.portal).toBe(a0.portal);
    expect(a1.bossIntro).toBe(a0.bossIntro);
    expect(a0.telegraphs).not.toBe(b0.telegraphs);
  });
});
