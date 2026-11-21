/**
 * The kinematic controller inside a real sim: the dash i-frame window (`R-7.5`, `R-3.8`),
 * freeze gating (`R-3.9`, `R-8.6`), the starting charge (`R-3.8`) and the collision with the
 * shipped region (`R-2.13`, `R-3.10`).
 */
import { describe, expect, it } from "vitest";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import { cinderBolt } from "@/content/abilities";
import { swiftStride } from "@/content/upgrades";
import { startRunLoadout } from "@/sim/progression";
import { applyLevelUpSelection } from "@/sim/systems/level-up-system";
import { createDamageInstance } from "@/sim/combat/damage-instance";
import type { PlayerStore, StatusStore } from "@/sim/combat";
import { playerHandleOf } from "@/sim/player";
import { idx } from "@/core/ecs";
import { healthStoreFor } from "@/sim/systems/health-system";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

function classic(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc1a5_51c0,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

function frame(seq: number, over: Partial<InputFrame> = {}): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq, ...over };
}

const DASH_PRESS = { buttons: INPUT_BUTTON.DASH, pressed: INPUT_BUTTON.DASH };

function playerHealth(h: SimHarness) {
  const handle = playerHandleOf(h.sim.world)!;
  return healthStoreFor(h.sim.world).recordFor(handle);
}

function hitPlayer(h: SimHarness, damage: number): void {
  const instance = createDamageInstance();
  instance.sourceHandle = h.sim.world.handles.alloc();
  instance.targetHandle = playerHandleOf(h.sim.world)!;
  instance.abilityId = null;
  instance.element = "Physical";
  instance.tick = h.sim.world.tick;
  instance.baseDamage = damage;
  instance.pctPool = 1;
  instance.defenderDR = 0;
  instance.defenderResistance = 0;
  instance.critEligible = false;
  instance.shield = 0;
  h.sim.world.queues.damage.enqueue(instance);
}

function playerHandleIndex(h: SimHarness): number {
  return idx(playerHandleOf(h.sim.world)!);
}

function playerRow(h: SimHarness) {
  const store = h.sim.world.stores.byName.get("Player") as PlayerStore;
  return store.get(playerHandleOf(h.sim.world)!)!;
}

/** Dash on the first step, then run `ticksBefore` idle steps and land one hit. */
function dashThenHit(ticksBefore: number): number {
  const h = classic();
  const before = playerHealth(h).health;
  h.step(1, { at: (seq) => frame(seq, { move: { x: -1, y: 0 }, ...DASH_PRESS }) });
  h.step(ticksBefore, { at: (seq) => frame(seq) });
  hitPlayer(h, 10);
  h.step(1, { at: (seq) => frame(seq) });
  return before - playerHealth(h).health;
}

describe("R-7.5 dash i-frames", () => {
  it("R-7.5: a hit inside the 12-tick dash window is discarded", () => {
    expect(dashThenHit(5)).toBe(0);
    expect(dashThenHit(10)).toBe(0);
  });

  it("R-7.5: a hit after the window lands, and with no dash the same hit lands", () => {
    expect(dashThenHit(11)).toBeGreaterThan(9);
    expect(dashThenHit(30)).toBeGreaterThan(9);
    const h = classic();
    const before = playerHealth(h).health;
    h.step(5, { at: (seq) => frame(seq) });
    hitPlayer(h, 10);
    h.step(1, { at: (seq) => frame(seq) });
    expect(before - playerHealth(h).health).toBeGreaterThan(9);
  });
});

describe("R-3.8 start charge and R-3.9 gating in a sim", () => {
  it("R-3.8: a new run starts with DASH_CHARGES_BASE = 1 charge and a dash spends it", () => {
    const h = classic();
    expect(playerRow(h).dashCharges).toBe(1);
    h.step(1, { at: (seq) => frame(seq, { move: { x: -1, y: 0 }, ...DASH_PRESS }) });
    expect(playerRow(h).dashCharges).toBe(0);
    // One dash tick covers DASH_SPEED_MPS / 60 ≈ 0.46 m; a walking tick about 0.01 m.
    expect(h.sim.world.progression.playerX).toBeGreaterThan(0.4);
  });

  it("R-3.9: a frozen player does not dash", () => {
    const h = classic();
    const handle = playerHandleOf(h.sim.world)!;
    const container = (h.sim.world.stores.byName.get("StatusEffects") as StatusStore).containerFor(
      handle,
    );
    container.instances.push({
      id: 0,
      kind: "Freeze",
      stacks: 1,
      sourceHandle: null,
      sourceDamage: 0,
      element: "Water",
      remainingTicks: 600,
      nextTickAt: -1,
      contagion: false,
      magnitude: 0,
    });
    h.step(3, { at: (seq) => frame(seq, { move: { x: -1, y: 0 }, ...DASH_PRESS }) });
    expect(playerRow(h).dashCharges).toBe(1);
    expect(h.sim.world.progression.playerX).toBe(0);
  });

  it("R-8.9: a stunned player does not dash, and dashes once the stun runs out", () => {
    const h = classic();
    const store = h.sim.world.stores.byName.get("Player") as PlayerStore;
    store.applyStun(playerHandleIndex(h), 5);
    h.step(3, { at: (seq) => frame(seq, { move: { x: -1, y: 0 }, ...DASH_PRESS }) });
    expect(playerRow(h).dashCharges, "no dash while stunned").toBe(1);
    expect(h.sim.world.progression.playerX).toBe(0);
    h.step(3, { at: (seq) => frame(seq) });
    expect(playerRow(h).stunTicksLeft).toBe(0);
    h.step(1, { at: (seq) => frame(seq, { move: { x: -1, y: 0 }, ...DASH_PRESS }) });
    expect(playerRow(h).dashCharges).toBe(0);
    // One dash tick covers DASH_SPEED_MPS / 60 ≈ 0.46 m; a walking tick about 0.01 m.
    expect(h.sim.world.progression.playerX).toBeGreaterThan(0.4);
  });
});

describe("R-3.10 in the shipped region", () => {
  it("R-3.10: a dash into rock_outer_06 (1.6 m tall) stops at its face, and without the dash the walk does too", () => {
    const dash = classic();
    dash.sim.world.progression.playerZ = 54;
    dash.step(1, { at: (seq) => frame(seq, { move: { x: 0, y: 1 }, ...DASH_PRESS }) });
    dash.step(20, { at: (seq) => frame(seq) });
    expect(dash.sim.world.progression.playerZ).toBeCloseTo(56 - 0.4, 6);
    const walk = classic();
    walk.sim.world.progression.playerZ = 54;
    walk.step(120, { at: (seq) => frame(seq, { move: { x: 0, y: 1 } }) });
    expect(walk.sim.world.progression.playerZ).toBeCloseTo(56 - 0.4, 6);
  });
});

describe("R-3.16 Swift Stride shortens the dash recharge", () => {
  function refillTick(levels: number): number {
    const h = classic();
    startRunLoadout(h.sim.world, cinderBolt);
    for (let i = 0; i < levels; i += 1) {
      applyLevelUpSelection(h.sim, h.sim.world.progression, {
        kind: "apply",
        upgradeDefId: swiftStride.id,
      });
    }
    h.step(1, { at: (seq) => frame(seq, { move: { x: -1, y: 0 }, ...DASH_PRESS }) });
    for (let t = 1; t < 200; t += 1) {
      h.step(1, { at: (seq) => frame(seq) });
      if (playerRow(h).dashCharges > 0) return t;
    }
    return -1;
  }

  it("R-3.16: with Swift Stride the charge returns sooner than without, by 6% per level", () => {
    expect(refillTick(0)).toBe(150);
    expect(refillTick(1)).toBe(141); // 150 × 0.94 = 141
    expect(refillTick(8)).toBe(78); // 150 × 0.52 = 78
  });
});
