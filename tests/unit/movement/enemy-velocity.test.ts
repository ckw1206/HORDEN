/**
 * Enemy carried velocity — `R-11.8` and `02` §4.4/§7.4.1's `Velocity` store.
 *
 * `R-11.8`: an enemy's velocity is integrated by `moveTowards` at
 * `ENEMY_ACCEL_MPSS` toward `normalize(desired + separation + avoidance) ×
 * moveSpeed`. That only produces an acceleration if the previous tick's velocity
 * is carried to the next. Without a `Velocity` row every tick integrated from
 * zero, so every enemy moved at `ENEMY_ACCEL_MPSS × dt` ≈ 0.4 m/s regardless of
 * its archetype. These tests drive the real `stepSimulation` path and read the
 * real stores, so deleting the store, its writer or the drain's row fails them.
 */

import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import { ENEMY_DEFS } from "@/content/enemies";
import { TICKS_PER_SECOND } from "@/core/time";
import { drainSpawnRequests } from "@/sim/spawn";
import { ENEMY_ACCEL_MPSS } from "@/sim/ai/steering";
import { healthStoreFor } from "@/sim/systems/health-system";
import { stateHash } from "@/sim/hash";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}
const TAPE = { at: frame };

/** The per-tick velocity gain the integrator allows. */
const ACCEL_PER_TICK = ENEMY_ACCEL_MPSS / TICKS_PER_SECOND;

interface VelocityView {
  has(index: number): boolean;
  get(index: number): { vx: number; vz: number } | undefined;
}
interface TransformView {
  get(index: number): { x: number; z: number } | undefined;
}

function liveSim(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc1a5_51c0,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

function moveSpeedOf(id: string): number {
  const def = ENEMY_DEFS.find((d) => (d.id as string) === id);
  if (def === undefined) throw new Error(`no EnemyDef ${id}`);
  return def.stats.moveSpeed;
}

/** Drain one `id` at (x, z) into a fresh world, before any tick has run, and return its slot. */
function spawnOne(h: SimHarness, id: string, x: number, z: number): number {
  const requests = h.sim.spawnScratch.requests;
  requests.count = 1;
  requests.archetypeIds[0] = id as never;
  requests.xs[0] = x;
  requests.ys[0] = 0;
  requests.zs[0] = z;
  requests.costs[0] = 1;
  requests.promotions[0] = 0;
  requests.usedAnchor[0] = false;
  expect(drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch)).toBe(1);
  const enemies = h.sim.world.stores.byName.get("Enemy") as { slots(): Iterable<number> };
  const slots = [...enemies.slots()];
  expect(slots.length, "a fresh world holds only the spawned enemy").toBe(1);
  return slots[0]!;
}

function speedAt(h: SimHarness, slot: number): number {
  const velocity = h.sim.world.stores.byName.get("Velocity") as VelocityView;
  const row = velocity.get(slot);
  return row === undefined ? 0 : Math.hypot(row.vx, row.vz);
}

describe("enemy movement carries velocity across ticks (R-11.8)", () => {
  it("the world builds a Velocity store and the drain gives each enemy a row at rest", () => {
    const h = liveSim();
    const velocity = h.sim.world.stores.byName.get("Velocity") as VelocityView | undefined;
    expect(velocity, "02 §4.4: the Velocity store must be built").toBeDefined();
    const slot = spawnOne(h, "basic_crawler", 10, 0);
    expect(velocity!.has(slot)).toBe(true);
    expect(speedAt(h, slot)).toBe(0);
  });

  it("a chasing enemy reaches its archetype max speed, and never exceeds it", () => {
    const h = liveSim();
    const maxSpeed = moveSpeedOf("basic_crawler");
    const slot = spawnOne(h, "basic_crawler", 12, 0);

    // First think happens on the enemy's staggered tick (R-11.7, at most
    // AI_THINK_INTERVAL_TICKS), then the speed climbs by one accel step per tick.
    const thinkSlack = 8;
    const ticksToMax = Math.ceil(maxSpeed / ACCEL_PER_TICK);
    let reachedAt = -1;
    let peak = 0;
    for (let tick = 1; tick <= ticksToMax + thinkSlack; tick += 1) {
      h.step(1, TAPE);
      const speed = speedAt(h, slot);
      peak = Math.max(peak, speed);
      if (reachedAt < 0 && Math.abs(speed - maxSpeed) < 1e-9) reachedAt = tick;
    }
    expect(reachedAt, "must reach moveSpeed within the integrator's ramp").toBeGreaterThan(0);
    expect(reachedAt).toBeGreaterThanOrEqual(ticksToMax);
    expect(peak).toBeLessThanOrEqual(maxSpeed + 1e-9);
    // The un-carried model topped out at one accel step (0.4 m/s); this is 7.5x that.
    expect(maxSpeed).toBeGreaterThan(ACCEL_PER_TICK * 5);
  });

  it("a chasing enemy covers distance at its speed, not at the accel step per second", () => {
    const h = liveSim();
    const maxSpeed = moveSpeedOf("fast_skitter");
    const slot = spawnOne(h, "fast_skitter", 30, 0);
    const transform = h.sim.world.stores.byName.get("Transform") as TransformView;
    const startX = transform.get(slot)!.x;
    const ticks = 60;
    for (let i = 0; i < ticks; i += 1) h.step(1, TAPE);
    const travelled = startX - transform.get(slot)!.x;
    // One second at full speed minus the ramp and think delay.
    expect(travelled).toBeGreaterThan(maxSpeed * 0.6);
    // Un-carried movement covered ACCEL_PER_TICK * ticks / TICKS_PER_SECOND.
    expect(travelled).toBeGreaterThan(ACCEL_PER_TICK * 3);
    expect(travelled).toBeLessThanOrEqual(maxSpeed * (ticks / TICKS_PER_SECOND) + 1e-6);
  });

  it("the Gilded Imp (flee_low_hp) flees at its own speed once low on health", () => {
    const h = liveSim();
    const fleeSpeed = moveSpeedOf("treasure_imp");
    const slot = spawnOne(h, "treasure_imp", 10, 0);
    // R-11.2's flee threshold is a health fraction; drop the imp below it.
    const handle = h.sim.world.handles.handleAt(slot);
    const record = healthStoreFor(h.sim.world).recordFor(handle);
    record.health = record.maxHealth * 0.1;

    const transform = h.sim.world.stores.byName.get("Transform") as TransformView;
    const startX = transform.get(slot)!.x;
    const ticksToMax = Math.ceil(fleeSpeed / ACCEL_PER_TICK);
    let peak = 0;
    for (let i = 0; i < ticksToMax + 10; i += 1) {
      h.step(1, TAPE);
      peak = Math.max(peak, speedAt(h, slot));
    }
    expect(peak).toBeCloseTo(fleeSpeed, 9);
    expect(transform.get(slot)!.x, "it flees away from the player at the origin").toBeGreaterThan(
      startX,
    );
  });

  it("02 §7.4.1: the carried velocity is hashed, so a different velocity moves the hash", () => {
    const a = liveSim();
    const b = liveSim();
    const slotA = spawnOne(a, "basic_crawler", 12, 0);
    const slotB = spawnOne(b, "basic_crawler", 12, 0);
    expect(stateHash(a.sim.world)).toBe(stateHash(b.sim.world));
    (
      b.sim.world.stores.byName.get("Velocity") as {
        set(index: number, row: { vx: number; vy: number; vz: number; grounded: number }): void;
      }
    ).set(slotB, { vx: 1, vy: 0, vz: 0, grounded: 1 });
    expect(slotA).toBe(slotB);
    expect(stateHash(a.sim.world)).not.toBe(stateHash(b.sim.world));
  });
});
