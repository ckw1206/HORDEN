import { describe, expect, it } from "vitest";
import { cinderBolt, pyreCataclysm } from "@/content/abilities";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import type { GameEvent } from "@/core/events";
import { drive, equip, newHarness, spawnDummy } from "./ability-harness";

/**
 * `22` §2: a skill's cast effects start on `AbilityFired`. The ability system emits it once per
 * fire, for an automatic instance and for the ultimate, carrying the skill, the caster and the muzzle.
 */

interface Fired {
  abilityId: string;
  ownerHandle: number;
  slotIndex: number;
  targetHandle: number;
  origin: { x: number; y: number; z: number };
}

const fired = (events: readonly GameEvent[]): Fired[] =>
  events.filter((e) => e.kind === "AbilityFired") as unknown as Fired[];

const press = (ticks: readonly number[]) => ({
  at: (tick: number): InputFrame => {
    const down = ticks.includes(tick) ? INPUT_BUTTON.ULTIMATE : 0;
    return {
      move: { x: 0, y: 0 },
      aimYaw: 0,
      aimPitch: 0,
      buttons: down,
      pressed: down,
      seq: tick,
    };
  },
});

describe("AbilityFired (22 §2)", () => {
  it("is emitted when an automatic skill fires at a target, with the skill, slot, target and muzzle", () => {
    const h = newHarness();
    const target = spawnDummy(h.sim, 6, 0);
    equip(h.sim, [cinderBolt]);
    drive(h, 30);
    const casts = fired(h.drainEvents());
    expect(casts.length).toBeGreaterThanOrEqual(1);
    const first = casts[0]!;
    expect(first.abilityId).toBe("cinder_bolt");
    expect(first.slotIndex).toBe(0);
    expect(first.targetHandle).toBe(target);
    expect(first.ownerHandle).not.toBe(0);
    expect(Number.isFinite(first.origin.x + first.origin.y + first.origin.z)).toBe(true);
  });

  it("is not emitted while no skill fires", () => {
    const h = newHarness();
    equip(h.sim, []);
    drive(h, 30);
    expect(fired(h.drainEvents())).toHaveLength(0);
  });

  it("is emitted once for an ultimate cast, beside UltimateUsed", () => {
    const h = newHarness();
    spawnDummy(h.sim, 8, 0);
    equip(h.sim, [], pyreCataclysm);
    drive(h, 10, press([5]));
    const events = h.drainEvents();
    const ult = fired(events).filter((e) => e.abilityId === "pyre_cataclysm");
    expect(ult).toHaveLength(1);
    expect(ult[0]!.slotIndex).toBe(255); // a u8: the ultimate is not an active slot
    expect(events.filter((e) => e.kind === "UltimateUsed")).toHaveLength(1);
  });
});
