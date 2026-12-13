/**
 * D-686: in a goddess defense run a boss's or an elite's skill that covers her hurts her, through
 * `sim/defense/pull`; outside a defense run nothing is registered and the call does nothing.
 */
import { describe, expect, it } from "vitest";
import { loadRunContent, createRunSim } from "@/app/run/create-run-sim";
import { stepSimulation } from "@/sim";
import { GODDESS } from "@/content/defense";
import { goddessAimPoint, hurtGoddessBySkill } from "@/sim/defense/pull";
import type { InputFrame } from "@/core/input";

const IDLE: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

function boot(mode: "defense" | "survival") {
  return createRunSim(
    { runSeed: 11, mode, creatureId: "emberling", difficulty: "Normal" },
    loadRunContent(),
  );
}

describe("skills hit the goddess (D-686)", () => {
  it("a skill hit takes her health, scaled by skillDamageMult", () => {
    const sim = boot("defense");
    stepSimulation(sim, 1, IDLE);
    const d = sim.defense!;
    const before = d.goddessHp + d.ward;
    hurtGoddessBySkill(sim.world, 100);
    const after = d.goddessHp + d.ward;
    expect(before - after).toBeCloseTo(100 * GODDESS.skillDamageMult, 5);
  });

  it("her aim point is the nearest point of her body, or the attacker's own point inside it", () => {
    const sim = boot("defense");
    stepSimulation(sim, 1, IDLE);
    const d = sim.defense!;
    const out = { x: 0, z: 0 };
    expect(goddessAimPoint(sim.world, d.gx + 20, d.gz, out)).toBe(true);
    expect(out.x).toBeCloseTo(d.gx + GODDESS.radiusM, 5);
    expect(out.z).toBeCloseTo(d.gz, 5);
    goddessAimPoint(sim.world, d.gx + 1, d.gz, out);
    expect(out.x).toBeCloseTo(d.gx + 1, 5);
  });

  it("a run that is not a defense run has no goddess to hit", () => {
    const sim = boot("survival");
    stepSimulation(sim, 1, IDLE);
    expect(goddessAimPoint(sim.world, 5, 5, { x: 0, z: 0 })).toBe(false);
    expect(() => hurtGoddessBySkill(sim.world, 100)).not.toThrow();
  });
});
