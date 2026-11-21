// R-25.4: the skill-effect pool's invariant, per-set recycling, live cap and coalescing.
import { describe, expect, it } from "vitest";
import {
  PHASE_IMPACT,
  POOL_SKILL_VFX_CAPACITY,
  VFX_IMPACT_COALESCE_S,
  VFX_INSTANCES_PER_SET_MAX,
  VFX_SETS,
  VFX_SKILL_LIVE_MAX,
  createEffectPool,
  playCast,
  playCritBurst,
  playImpact,
  playLinger,
  playLingerAtCast,
} from "@/render/effects";
import { CRIT_BURST_S } from "@/render/feedback";

describe("R-25.4 effect pool", () => {
  it("R-25.4: allocate to the cap, release all: zero live, every column reset", () => {
    const pool = createEffectPool();
    expect(pool.capacity).toBe(POOL_SKILL_VFX_CAPACITY);
    // One set's cap is 16, so spread over sets to reach the live cap.
    let spawned = 0;
    for (let i = 0; spawned < VFX_SKILL_LIVE_MAX + 20; i += 1) {
      if (pool.spawn(i % VFX_SETS.length, 0, 0, 0, 1, 5, 5, 5, 1, 1, 1, 1, -1, false)) spawned += 1;
      if (i > 10_000) break;
    }
    expect(pool.live).toBe(VFX_SKILL_LIVE_MAX);
    expect(pool.dropped).toBeGreaterThan(0);
    pool.releaseAll();
    expect(pool.live).toBe(0);
    for (let i = 0; i < pool.capacity; i += 1) {
      expect(pool.life[i]).toBe(0);
      expect(pool.x[i]).toBe(0);
      expect(pool.scale[i]).toBe(0);
    }
  });

  it("past a set's cap the oldest instance of that set is recycled, other sets are untouched", () => {
    const pool = createEffectPool();
    pool.spawn(1, 0, 0, 0, 9, 99, 0, 0, 0, 0, 0, 1, -1, false); // another set's instance
    for (let i = 0; i < VFX_INSTANCES_PER_SET_MAX; i += 1) {
      pool.spawn(0, 0, 0, 0, 9, i, 0, 0, 0, 0, 0, 1, -1, false);
    }
    expect(pool.liveOfSet(0)).toBe(VFX_INSTANCES_PER_SET_MAX);
    expect(pool.spawn(0, 0, 0, 0, 9, 100, 0, 0, 0, 0, 0, 1, -1, false)).toBe(true);
    expect(pool.liveOfSet(0)).toBe(VFX_INSTANCES_PER_SET_MAX);
    expect(pool.recycled).toBe(1);
    const xs = Array.from(pool.x.slice(0, pool.live));
    expect(xs).not.toContain(0); // the oldest (x = 0) went
    expect(xs).toContain(100);
    expect(pool.liveOfSet(1)).toBe(1);
    expect(xs).toContain(99);
  });

  it("R-25.4: a crowd of impacts recycles only impacts, never the cast, flight or linger of the set", () => {
    const pool = createEffectPool();
    expect(playCast(pool, "sundering_arc", 0, 0, 0, 0, 4, 0)).toBe(true);
    expect(playLinger(pool, "sundering_arc", 0, 0, 0, 0, 0.3)).toBe(true);
    const phasesOf = () =>
      Array.from(pool.phase.slice(0, pool.live)).filter((p) => p !== PHASE_IMPACT).length;
    expect(phasesOf()).toBe(3);
    for (let k = 0; k < VFX_INSTANCES_PER_SET_MAX * 2; k += 1) {
      playImpact(pool, "sundering_arc", 10 + k, k, 0, 2, 0);
    }
    expect(pool.live).toBe(VFX_INSTANCES_PER_SET_MAX);
    expect(phasesOf()).toBe(3);
    // The impacts left are the newest.
    const xs = Array.from(pool.x.slice(0, pool.live)).filter((x) => x > 0);
    expect(Math.min(...xs)).toBe(VFX_INSTANCES_PER_SET_MAX * 2 - (VFX_INSTANCES_PER_SET_MAX - 3));
    // A set whose every live instance is a non-impact refuses a new impact at the cap.
    const full = createEffectPool();
    for (let i = 0; i < VFX_INSTANCES_PER_SET_MAX; i += 1) {
      full.spawn(0, 0, 0, 0, 9, i, 0, 0, 0, 0, 0, 1, -1, false);
    }
    expect(full.spawn(0, 0, 0, PHASE_IMPACT, 9, 50, 0, 0, 0, 0, 0, 1, 7, true)).toBe(false);
    expect(full.dropped).toBe(1);
  });

  it("an expired instance is released after its lifetime", () => {
    const pool = createEffectPool();
    pool.spawn(0, 0, 0, 0, 0.1, 0, 0, 0, 0, 0, 0, 1, -1, false);
    pool.update(0.05);
    expect(pool.live).toBe(1);
    pool.update(0.06);
    expect(pool.live).toBe(0);
  });

  it("impacts of one set on one target within VFX_IMPACT_COALESCE_S play once", () => {
    const pool = createEffectPool();
    expect(playImpact(pool, "cinder_bolt", 7, 0, 0, 0, 0)).toBe(true);
    expect(playImpact(pool, "cinder_bolt", 7, 0, 0, 0, 0)).toBe(false);
    expect(pool.coalesced).toBe(1);
    // A different target, and the same target once the window has passed, both play.
    expect(playImpact(pool, "cinder_bolt", 8, 0, 0, 0, 0)).toBe(true);
    pool.update(VFX_IMPACT_COALESCE_S + 0.01);
    expect(playImpact(pool, "cinder_bolt", 7, 0, 0, 0, 0)).toBe(true);
    expect(pool.live).toBe(3);
  });
});

describe("R-25.1 / R-25.3 playing a set", () => {
  it("a cast plays cast and travel phases; an unknown skill plays nothing", () => {
    const pool = createEffectPool();
    // A melee or burst skill with a travel phase flies it; a projectile skill draws its body on the
    // projectile instead (R-32.2), so only its cast plays here.
    expect(playCast(pool, "sundering_arc", 0, 0, 0, 3, 0, 0)).toBe(true);
    expect(pool.live).toBe(2);
    expect(playCast(pool, "swiftshot", 0, 0, 0, 3, 0, 0)).toBe(true);
    expect(pool.live).toBe(3);
    expect(playCast(pool, "goblin_spit", 0, 0, 0, 3, 0, 0)).toBe(false);
    expect(playImpact(pool, "goblin_spit", 1, 0, 0, 0, 0)).toBe(false);
    expect(pool.live).toBe(3);
  });

  it("an authored linger plays its authored length; a sim linger needs the sim's lifetime", () => {
    const pool = createEffectPool();
    expect(playLinger(pool, "flame_nova", 0, 0, 0, 0)).toBe(true);
    expect(pool.life[0]).toBeCloseTo(0.4);
    expect(playLinger(pool, "root_network", 0, 0, 0, 0)).toBe(false);
    expect(playLinger(pool, "root_network", 0, 0, 0, 2.5)).toBe(true);
    expect(pool.life[1]).toBeCloseTo(2.5);
  });

  it("the crit burst lasts CRIT_BURST_S (R-24.2)", () => {
    const pool = createEffectPool();
    expect(playCritBurst(pool, "fire", 0, 0, 0)).toBe(true);
    expect(pool.life[0]).toBeCloseTo(CRIT_BURST_S);
    expect(pool.phase[0]).toBe(PHASE_IMPACT);
  });
});

describe("R-25.3 linger lifetimes come from the content record", () => {
  it("a buff lingers for its buff duration, an aura or zone for its area duration", () => {
    const life = (skill: string, tx = 0, tz = 0, has = false): number => {
      const pool = createEffectPool();
      expect(playLingerAtCast(pool, skill, 0, 0, 0, tx, tz, has)).toBe(true);
      return pool.life[0]!;
    };
    expect(life("quickening_gale")).toBeCloseTo(6);
    expect(life("deep_current")).toBeCloseTo(4);
    expect(life("stone_eruption")).toBeCloseTo(3);
    expect(life("flame_nova")).toBeCloseTo(0.4); // authored
  });

  it("a ground zone lingers at the target, every other linger at the origin", () => {
    const at = (skill: string): number => {
      const pool = createEffectPool();
      playLingerAtCast(pool, skill, 1, 0, 1, 9, 9, true);
      return pool.x[0]!;
    };
    expect(at("stone_eruption")).toBe(9);
    expect(at("deep_current")).toBe(1);
    const pool = createEffectPool();
    expect(playLingerAtCast(pool, "swiftshot", 0, 0, 0, 0, 0, false)).toBe(false);
  });
});
