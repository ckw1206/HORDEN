import { describe, expect, it } from "vitest";
import {
  ACT_FLOATS,
  COLOR_FLOATS,
  ENEMY_INSTANCE_CAPACITY,
  MATRIX_FLOATS,
  POOL_ORB_CAPACITY,
  POSE_FLOATS,
  PROJECTILE_INSTANCE_CAPACITY,
  VISUALS,
  createInstancePool,
  createSnapshotBridge,
} from "@/render/scene";
import { MAX_PROJECTILES_ALIVE, POOL_ENEMY_CAPACITY } from "@/content/balance";
import { POOL_CAPACITIES } from "@/sim/ecs/pools/registry";

/**
 * AGENTS §4 pool invariant, `13` §3 / §5.5 (fixed capacity, no growth, drop and count at
 * capacity), `R-11.14` (`POOL_ENEMY_CAPACITY`, `MAX_PROJECTILES_ALIVE`).
 */
describe("createInstancePool — 13 §5.5 fixed capacity", () => {
  it("hands out exactly `capacity` slots, then refuses and counts", () => {
    const pool = createInstancePool(4);
    const slots = [pool.acquire(), pool.acquire(), pool.acquire(), pool.acquire()];
    expect(slots).toEqual([0, 1, 2, 3]);
    expect(pool.live).toBe(4);
    expect(pool.acquire()).toBe(-1);
    expect(pool.acquire()).toBe(-1);
    expect(pool.live).toBe(4);
    expect(pool.dropped).toBe(2);
  });

  it("releaseAll returns the pool to zero live and clears what the slots held", () => {
    const pool = createInstancePool(3);
    for (let s = pool.acquire(); s >= 0; s = pool.acquire()) {
      pool.matrices.fill(7, s * MATRIX_FLOATS, (s + 1) * MATRIX_FLOATS);
      pool.colors.fill(0.5, s * COLOR_FLOATS, (s + 1) * COLOR_FLOATS);
      pool.poses.fill(3, s * POSE_FLOATS, (s + 1) * POSE_FLOATS);
      pool.acts.fill(2, s * ACT_FLOATS, (s + 1) * ACT_FLOATS);
      pool.ids[s] = 11;
    }
    expect(pool.acts.every((v) => v === 2)).toBe(true);
    expect(pool.live).toBe(3);
    pool.releaseAll();
    expect(pool.live).toBe(0);
    expect(pool.dropped).toBe(0);
    expect(pool.matrices.length).toBe(3 * MATRIX_FLOATS);
    expect(pool.matrices.every((v) => v === 0)).toBe(true);
    expect(pool.colors.every((v) => v === 0)).toBe(true);
    // R-27.18: a baked lane's act rows are cleared too, so no stale clip plays on a reused slot.
    expect(pool.poses.length).toBe(3 * POSE_FLOATS);
    expect(pool.poses.every((v) => v === 0)).toBe(true);
    expect(pool.acts.length).toBe(3 * ACT_FLOATS);
    expect(pool.acts.every((v) => v === 0)).toBe(true);
    expect(pool.ids.every((v) => v === 0)).toBe(true);
    expect(pool.acquire()).toBe(0);
  });

  it("never grows: the backing arrays keep their identity and length across cycles", () => {
    const pool = createInstancePool(8);
    const matrices = pool.matrices;
    const colors = pool.colors;
    for (let cycle = 0; cycle < 5; cycle += 1) {
      for (let i = 0; i < 20; i += 1) pool.acquire();
      pool.releaseAll();
    }
    expect(pool.matrices).toBe(matrices);
    expect(pool.colors).toBe(colors);
    expect(pool.matrices.length).toBe(8 * MATRIX_FLOATS);
    expect(pool.live).toBe(0);
  });

  it("rejects a capacity that is not a whole number of at least 1", () => {
    expect(() => createInstancePool(0)).toThrow(RangeError);
    expect(() => createInstancePool(2.5)).toThrow(RangeError);
    expect(() => createInstancePool(Number.NaN)).toThrow(RangeError);
  });
});

describe("bridge pools are sized by the cap rules — R-11.14, 13 §5.5", () => {
  it("takes the enemy and projectile capacities from the rulebook's declaration site", () => {
    expect(ENEMY_INSTANCE_CAPACITY).toBe(POOL_ENEMY_CAPACITY);
    expect(PROJECTILE_INSTANCE_CAPACITY).toBe(MAX_PROJECTILES_ALIVE);
  });

  it("agrees with the sim's own pool table for orbs, enemies and projectiles", () => {
    expect(POOL_ORB_CAPACITY).toBe(POOL_CAPACITIES.orb);
    expect(ENEMY_INSTANCE_CAPACITY).toBe(POOL_CAPACITIES.enemy);
    expect(PROJECTILE_INSTANCE_CAPACITY).toBe(POOL_CAPACITIES.projectile);
  });

  it("gives each registry kind a pool of exactly its registry capacity", () => {
    const bridge = createSnapshotBridge();
    expect(bridge.pools).toHaveLength(VISUALS.length);
    VISUALS.forEach((visual, i) => {
      expect(bridge.pools[i]!.capacity).toBe(visual.capacity);
    });
  });
});
