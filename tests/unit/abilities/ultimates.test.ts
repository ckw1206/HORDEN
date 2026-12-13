import { describe, expect, it } from "vitest";
import { cinderBolt, pyreCataclysm, sunderingArc, verdantMaw } from "@/content/abilities";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import { secondsToTicks } from "@/core/time";
import type { GameEvent } from "@/core/events";
import { createUiProjection, publishUiProjection } from "@/sim";
import { casterHandleFor, summonStoreFor } from "@/sim/abilities";
import { statusStoreFor } from "@/sim/systems/status-effect-system";
import type { PlayerStore } from "@/sim/combat";
import { idx } from "@/core/ecs";
import {
  damageEvents,
  drive,
  equip,
  healthOf,
  immortal,
  newHarness,
  spawnDummy,
  DUMMY_HP,
} from "./ability-harness";

/**
 * `R-5.15`/`R-5.17`: each creature's ultimate casts on the latched `ULTIMATE`
 * rising edge, restarts its cooldown, and is blocked while on cooldown or frozen.
 */

/**
 * A tape that presses the ultimate only on the listed ticks. Each fed frame
 * carries its tick as `seq` — one distinct latched frame per tick (R-14.6) —
 * so a listed tick is a fresh press edge for once-per-frame consumption (R-18.2).
 */
function pressAt(ticks: readonly number[]): { at(seq: number): InputFrame } {
  return {
    at: (tick) => {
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
  };
}

function used(events: readonly GameEvent[], id: string): number {
  return events.filter(
    (e) => e.kind === "UltimateUsed" && (e as unknown as { abilityId: string }).abilityId === id,
  ).length;
}

describe("sundering_arc — delayed cone (R-5.19)", () => {
  it("R-5.19: the cone strikes impactDelayS after the cast, not on it", () => {
    const h = newHarness();
    const unit = spawnDummy(h.sim, 0, 4);
    equip(h.sim, [cinderBolt], sunderingArc);
    drive(h, 10, pressAt([5]));
    const cast = h.drainEvents();
    const castTick = cast.find((e) => e.kind === "UltimateUsed")!.tick;
    expect(damageEvents(cast, unit).filter((e) => e.abilityId === "sundering_arc")).toHaveLength(0);
    drive(h, secondsToTicks(2), pressAt([]));
    const hits = damageEvents(h.drainEvents(), unit).filter((e) => e.abilityId === "sundering_arc");
    expect(hits).toHaveLength(1);
    expect(hits[0]!.tick - castTick).toBe(secondsToTicks(sunderingArc.impactDelayS!));
  });
});

describe("pyre_cataclysm — the Mage (R-5.15, R-5.12)", () => {
  it("casts on its button: three Fire waves spaced multiHitIntervalS, each burning the unit", () => {
    const h = newHarness();
    const unit = spawnDummy(h.sim, 8, 0);
    const { ultimate } = equip(h.sim, [cinderBolt], pyreCataclysm);
    // Keep the starter from firing so only the ultimate damages: no unit in 16 m would be too far.
    drive(h, 10, pressAt([5]));
    const events = h.drainEvents();
    expect(used(events, "pyre_cataclysm")).toBe(1);
    expect(ultimate!.cooldownRemainingTicks).toBeGreaterThan(0);
    drive(h, secondsToTicks(3), pressAt([]));
    const all = events.concat(h.drainEvents());
    const waves = damageEvents(all, unit).filter((e) => e.abilityId === "pyre_cataclysm");
    expect(waves).toHaveLength(3);
    for (const w of waves) expect(w.amount).toBe(40 * (1 + 0)); // pool: no modifiers, buff 0 early
    expect(waves[1]!.tick - waves[0]!.tick).toBe(secondsToTicks(0.4));
    expect(waves[2]!.tick - waves[1]!.tick).toBe(secondsToTicks(0.4));
    expect(all.filter((e) => e.kind === "StatusApplied").length).toBeGreaterThanOrEqual(1);
  });

  it("R-5.19: no damage before impactDelayS; the first wave lands on that tick after the cast", () => {
    const h = newHarness();
    const unit = spawnDummy(h.sim, 8, 0);
    equip(h.sim, [cinderBolt], pyreCataclysm);
    drive(h, 10, pressAt([5]));
    const cast = h.drainEvents();
    const castTick = cast.find((e) => e.kind === "UltimateUsed")!.tick;
    expect(damageEvents(cast, unit).filter((e) => e.abilityId === "pyre_cataclysm")).toHaveLength(
      0,
    );
    drive(h, secondsToTicks(3), pressAt([]));
    const waves = damageEvents(h.drainEvents(), unit).filter(
      (e) => e.abilityId === "pyre_cataclysm",
    );
    expect(waves[0]!.tick - castTick).toBe(secondsToTicks(pyreCataclysm.impactDelayS!));
  });

  it("does not cast without the button, and not again while on cooldown (R-5.17)", () => {
    const h = newHarness();
    spawnDummy(h.sim, 8, 0);
    equip(h.sim, [], pyreCataclysm);
    h.step(20, pressAt([]));
    expect(used(h.drainEvents(), "pyre_cataclysm")).toBe(0);
    h.step(20, pressAt([21, 30, 40]));
    expect(used(h.drainEvents(), "pyre_cataclysm")).toBe(1);
  });

  it("is ready again after ultimateCooldownS and the HUD projection says so (R-5.17)", () => {
    const h = newHarness(4242, true);
    spawnDummy(h.sim, 8, 0);
    equip(h.sim, [], pyreCataclysm);
    immortal(h.sim);
    const hud = createUiProjection();
    publishUiProjection(h.sim, hud);
    expect(hud.ultimate.ready).toBe(true);
    h.step(5, pressAt([2]));
    publishUiProjection(h.sim, hud);
    expect(hud.ultimate.ready).toBe(false);
    expect(hud.ultimate.cooldownLeft).toBeGreaterThan(29);
    h.drainEvents();
    h.step(secondsToTicks(30), pressAt([]));
    publishUiProjection(h.sim, hud);
    expect(
      `${hud.ultimate.ready} phase=${h.sim.world.run.phase} left=${hud.ultimate.cooldownLeft}`,
    ).toBe("true phase=RUN_ACTIVE left=0");
    h.step(3, pressAt([h.sim.world.tick + 1]));
    expect(used(h.drainEvents(), "pyre_cataclysm")).toBe(1);
  });

  it("is blocked while the caster is frozen (R-5.15, R-8.6)", () => {
    const h = newHarness();
    equip(h.sim, [], pyreCataclysm);
    h.step(2, pressAt([]));
    const caster = casterHandleFor(h.sim)!;
    statusStoreFor(h.sim.world).containerFor(caster).instances.push({
      id: 99,
      kind: "Freeze",
      stacks: 1,
      sourceHandle: null,
      sourceDamage: 0,
      element: "Water",
      remainingTicks: 600,
      nextTickAt: 1_000_000,
      magnitude: 0,
      contagion: false,
    });
    h.drainEvents();
    h.step(5, pressAt([h.sim.world.tick + 1, h.sim.world.tick + 2]));
    expect(used(h.drainEvents(), "pyre_cataclysm")).toBe(0);
  });

  it("is blocked while the caster is stunned, and casts once the stun ends (R-8.9)", () => {
    const h = newHarness();
    equip(h.sim, [], pyreCataclysm);
    h.step(2, pressAt([]));
    const caster = casterHandleFor(h.sim)!;
    const players = h.sim.world.stores.byName.get("Player") as PlayerStore;
    players.applyStun(idx(caster), 5);
    h.drainEvents();
    const t = h.sim.world.tick;
    h.step(5, pressAt([t + 1, t + 3]));
    expect(used(h.drainEvents(), "pyre_cataclysm")).toBe(0);
    h.step(3, pressAt([h.sim.world.tick + 1]));
    expect(used(h.drainEvents(), "pyre_cataclysm")).toBe(1);
  });

  it("an automatic ability does not fire while stunned, and its cooldown keeps ticking (R-8.9)", () => {
    const h = newHarness();
    const unit = spawnDummy(h.sim, 4, 0);
    const { active } = equip(h.sim, [cinderBolt]);
    const caster = casterHandleFor(h.sim)!;
    const players = h.sim.world.stores.byName.get("Player") as PlayerStore;
    players.applyStun(idx(caster), 600);
    const bolt = active[0]!;
    bolt.startCooldown();
    expect(bolt.cooldownRemainingTicks).toBeGreaterThan(0);
    h.step(bolt.cooldownRemainingTicks + 30, pressAt([]));
    expect(bolt.cooldownRemainingTicks, "cooldown ran down while stunned").toBe(0);
    expect(damageEvents(h.drainEvents(), unit)).toHaveLength(0);
    expect(healthOf(h.sim, unit)).toBe(DUMMY_HP);
  });
});

describe("verdant_maw — summon ultimate (R-5.16)", () => {
  /** Steps a tick at a time; the tick offset from the cast at which the first guardian is live, or -1. */
  function spawnOffset(cancelAt: number | null): number {
    const h = newHarness(undefined, true);
    const caster = casterHandleFor(h.sim)!;
    equip(h.sim, [], verdantMaw);
    h.step(10, pressAt([3]));
    const store = summonStoreFor(h.sim.world);
    const start = h.drainEvents().find((e) => e.kind === "UltimateUsed")!.tick;
    expect(store.liveCount()).toBe(0);
    for (let i = 0; i < secondsToTicks(2); i += 1) {
      if (cancelAt === i) h.sim.world.queues.destroy.destroy(caster);
      h.step(1, pressAt([]));
      if (store.liveCount() > 0) return h.sim.world.tick - start;
    }
    return -1;
  }

  it("R-5.20: no guardian at the cast, one exactly secondsToTicks(impactDelayS) later", () => {
    const at = spawnOffset(null);
    expect(at).toBe(secondsToTicks(verdantMaw.impactDelayS!));
  });

  it("R-5.20: a caster gone before the due tick cancels the spawn", () => {
    expect(spawnOffset(5)).toBe(-1);
  });

  it("R-5.19: the guardian's damage zone starts impactDelayS after the cast", () => {
    const h = newHarness(undefined, true);
    const unit = spawnDummy(h.sim, 0, 1.5);
    equip(h.sim, [], verdantMaw);
    h.step(10, pressAt([3]));
    const cast = h.drainEvents();
    const castTick = cast.find((e) => e.kind === "UltimateUsed")!.tick;
    expect(damageEvents(cast, unit).filter((e) => e.abilityId === "verdant_maw")).toHaveLength(0);
    h.step(secondsToTicks(2), pressAt([]));
    const hits = damageEvents(h.drainEvents(), unit).filter((e) => e.abilityId === "verdant_maw");
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]!.tick - castTick).toBe(secondsToTicks(verdantMaw.impactDelayS!));
  });

  it("summons a guardian that lives summon.lifetimeS and then expires", () => {
    // The guardian cleaves (D-273), so it kills the harness's wave enemies and the resulting
    // level-ups would pause the sim and freeze the summon's lifetime; `true` answers them.
    const h = newHarness(undefined, true);
    equip(h.sim, [], verdantMaw);
    h.step(10, pressAt([3]));
    expect(used(h.drainEvents(), "verdant_maw")).toBe(1);
    const store = summonStoreFor(h.sim.world);
    expect(store.liveCount()).toBe(0); // R-5.20: it spawns at impactDelayS
    h.step(secondsToTicks(1), pressAt([]));
    expect(store.liveCount()).toBe(1);
    h.step(secondsToTicks(12) + 5, pressAt([]));
    expect(store.liveCount()).toBe(0);
  });
});
