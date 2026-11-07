/**
 * `R-3.1` — the player's maximum speed is
 * `PLAYER_MAX_SPEED_MPS × (1 + ΣmoveSpeedPct)`, clamped to
 * `PLAYER_MAX_SPEED_CAP_MPS`, with `ΣmoveSpeedPct` read from the run's modifiers.
 * Speed is measured per tick from the position `PlayerMovementSystem` writes,
 * after an Attribute upgrade is applied through the real application seam.
 */
import { describe, expect, it } from "vitest";
import { cinderBolt } from "@/content/abilities";
import { attrDamage, attrMoveSpeed } from "@/content/upgrades";
import type { InputFrame } from "@/core/input";
import { TICKS_PER_SECOND } from "@/core/time";
import { startRunLoadout } from "@/sim/progression";
import { applyLevelUpSelection } from "@/sim/systems/level-up-system";
import { PLAYER_MAX_SPEED_CAP_MPS, PLAYER_MAX_SPEED_MPS } from "@/sim/systems/movement-system";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

function classic(): SimHarness {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc1a5_51c0,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
  startRunLoadout(h.sim.world, cinderBolt);
  return h;
}

function take(h: SimHarness, upgradeDefId: string, times = 1): void {
  for (let i = 0; i < times; i += 1) {
    applyLevelUpSelection(h.sim, h.sim.world.progression, { kind: "apply", upgradeDefId });
  }
}

function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 1 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}

/** The saturated forward speed after 40 ticks of held input, m/s. */
function topSpeed(h: SimHarness): number {
  const p = h.sim.world.progression;
  let speed = 0;
  for (let i = 0; i < 40; i += 1) {
    const before = p.playerZ;
    h.step(1, { at: frame });
    speed = (p.playerZ - before) * TICKS_PER_SECOND;
  }
  return speed;
}

describe("R-3.1 move speed from the in-run stat sheet", () => {
  it("R-3.1: with no attribute taken the saturated speed is exactly PLAYER_MAX_SPEED_MPS", () => {
    expect(topSpeed(classic())).toBeCloseTo(PLAYER_MAX_SPEED_MPS, 9);
  });

  it("R-3.1: taking up_attr_move_speed once raises the saturated speed by exactly 5%", () => {
    const h = classic();
    take(h, attrMoveSpeed.id);
    expect(topSpeed(h)).toBeCloseTo(PLAYER_MAX_SPEED_MPS * 1.05, 9);
  });

  it("R-3.1: three levels sum additively into the pool (1 + 3 × 0.05)", () => {
    const h = classic();
    take(h, attrMoveSpeed.id, 3);
    expect(topSpeed(h)).toBeCloseTo(PLAYER_MAX_SPEED_MPS * (1 + 0.05 * 3), 9);
  });

  it("R-3.1: a different attribute leaves the speed unchanged (the control moves only its own stat)", () => {
    const h = classic();
    take(h, attrDamage.id, 3);
    expect(topSpeed(h)).toBeCloseTo(PLAYER_MAX_SPEED_MPS, 9);
  });

  it("R-3.1: ΣmoveSpeedPct that would exceed the cap is clamped to PLAYER_MAX_SPEED_CAP_MPS", () => {
    const h = classic();
    const run = h.sim.world.progression;
    run.modifiers.push({
      id: run.nextModifierId,
      sourceKind: "runUpgrade",
      sourceId: "test",
      stat: "moveSpeedPct",
      op: "pctAdd",
      value: 3,
    });
    run.nextModifierId += 1;
    expect(PLAYER_MAX_SPEED_MPS * (1 + 3)).toBeGreaterThan(PLAYER_MAX_SPEED_CAP_MPS);
    expect(topSpeed(h)).toBeCloseTo(PLAYER_MAX_SPEED_CAP_MPS, 9);
  });
});
