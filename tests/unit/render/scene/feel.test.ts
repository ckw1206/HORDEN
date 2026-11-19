/**
 * The headless feel pieces (`R-4.10`, `R-24.12`, `R-24.13`, `R-28.12`): the cue limiter, the
 * crowd count, the XP magnet arc and the run-end beat.
 */
import { describe, expect, it } from "vitest";
import { MESH_KIND } from "@/core/contracts";
import {
  CAM_DENSITY_HIGH,
  CAM_DENSITY_LOW,
  CAM_DENSITY_RADIUS_M,
  MATRIX_FLOATS,
  PICKUP_SPARKLE_MIN_INTERVAL_S,
  RUN_END_BEAT_DEFEAT_S,
  RUN_END_BEAT_VICTORY_S,
  RUN_END_KIND,
  RUN_END_SLOW_IN_S,
  RUN_END_TIME_SCALE,
  XP_MAGNET_ARC_AMP_M,
  XP_MAGNET_ARC_RADIUS_M,
  XP_MAGNET_LIFT_M,
  bendXpOrbs,
  createRateLimiter,
  createRunEndBeat,
  crowdDensity,
  runEndBeatS,
} from "@/render/scene";
import { createInstancePool } from "@/render/scene/instance-pool";

describe("R-24.13 cue limiter", () => {
  it("a hundred orbs in one frame play one cue; a steady stream plays one per interval", () => {
    const burst = createRateLimiter(PICKUP_SPARKLE_MIN_INTERVAL_S);
    let taken = 0;
    for (let i = 0; i < 100; i += 1) if (burst.take(1)) taken += 1;
    expect(taken).toBe(1);
    expect(burst.refused).toBe(99);

    const stream = createRateLimiter(PICKUP_SPARKLE_MIN_INTERVAL_S);
    taken = 0;
    // 100 orbs over 1.5 s of real time, one every 15 ms.
    for (let i = 0; i < 100; i += 1) if (stream.take(i * 0.015)) taken += 1;
    expect(taken).toBeGreaterThan(15);
    expect(taken).toBeLessThanOrEqual(Math.ceil(1.5 / PICKUP_SPARKLE_MIN_INTERVAL_S) + 1);
  });

  it("takes again once the interval has passed, and a reset forgets the last one", () => {
    const l = createRateLimiter(0.1);
    expect(l.take(0)).toBe(true);
    expect(l.take(0.09)).toBe(false);
    expect(l.take(0.1)).toBe(true);
    l.reset();
    expect(l.take(0.1)).toBe(true);
    expect(l.refused).toBe(0);
  });
});

/** A snapshot's packed rows for `kinds` at `(x, z)` pairs. */
function rows(spec: readonly [number, number, number][]): {
  entities: Float32Array;
  handles: Float64Array;
} {
  const entities = new Float32Array(spec.length * 7);
  const handles = new Float64Array(spec.length);
  spec.forEach(([kind, x, z], i) => {
    entities[i * 7] = i;
    entities[i * 7 + 1] = x;
    entities[i * 7 + 3] = z;
    entities[i * 7 + 5] = kind;
    handles[i] = i + 1;
  });
  return { entities, handles };
}

describe("R-4.10 crowdDensity", () => {
  const ring = (n: number, r: number, kind: number): [number, number, number][] =>
    Array.from({ length: n }, (_, i) => [kind, r * Math.cos(i), r * Math.sin(i)]);

  it("is 0 at the low count, 1 at the high count and linear between", () => {
    const at = (n: number): number => {
      const { entities, handles } = rows(ring(n, 5, MESH_KIND.ENEMY_BASIC));
      return crowdDensity(entities, handles, 0, 0);
    };
    expect(at(CAM_DENSITY_LOW)).toBe(0);
    expect(at(CAM_DENSITY_HIGH)).toBe(1);
    expect(at(CAM_DENSITY_HIGH + 30)).toBe(1);
    expect(at((CAM_DENSITY_LOW + CAM_DENSITY_HIGH) / 2)).toBeCloseTo(0.5, 6);
  });

  it("counts only enemies inside the radius: not far ones, bosses, orbs or the player", () => {
    const near = ring(CAM_DENSITY_HIGH, CAM_DENSITY_RADIUS_M - 0.5, MESH_KIND.ENEMY_BASIC);
    const far = ring(50, CAM_DENSITY_RADIUS_M + 3, MESH_KIND.ENEMY_BASIC);
    const noise = [
      ...ring(50, 3, MESH_KIND.BOSS),
      ...ring(50, 3, MESH_KIND.XP_ORB),
      ...ring(50, 3, MESH_KIND.PLAYER),
    ];
    const a = rows([...far, ...noise]);
    expect(crowdDensity(a.entities, a.handles, 0, 0)).toBe(0);
    const b = rows([...near, ...far, ...noise]);
    expect(crowdDensity(b.entities, b.handles, 0, 0)).toBe(1);
  });
});

describe("R-24.12 bendXpOrbs", () => {
  function poolWith(positions: readonly [number, number][]): ReturnType<typeof createInstancePool> {
    const pool = createInstancePool(16);
    for (const [x, z] of positions) {
      const slot = pool.acquire();
      const o = slot * MATRIX_FLOATS;
      pool.matrices[o] = pool.matrices[o + 5] = pool.matrices[o + 10] = pool.matrices[o + 15] = 1;
      pool.matrices[o + 12] = x;
      pool.matrices[o + 13] = 0.3;
      pool.matrices[o + 14] = z;
      pool.ids[slot] = slot;
    }
    return pool;
  }

  it("bends an orb at half the radius by the full swing and lift, perpendicular to its way in", () => {
    const pool = poolWith([[XP_MAGNET_ARC_RADIUS_M / 2, 0]]);
    expect(bendXpOrbs(pool, 0, 0)).toBe(1);
    // Orb on +x, player at the origin: the way in is −x, so the swing is along z.
    expect(pool.matrices[12]).toBeCloseTo(XP_MAGNET_ARC_RADIUS_M / 2, 5);
    expect(Math.abs(pool.matrices[14]!)).toBeCloseTo(XP_MAGNET_ARC_AMP_M, 5);
    expect(pool.matrices[13]).toBeCloseTo(0.3 + XP_MAGNET_LIFT_M, 5);
  });

  it("leaves orbs outside the radius and orbs on the player where the sim put them", () => {
    const pool = poolWith([
      [XP_MAGNET_ARC_RADIUS_M + 1, 0],
      [0.0001, 0],
    ]);
    expect(bendXpOrbs(pool, 0, 0)).toBe(0);
    expect(pool.matrices[12]).toBe(XP_MAGNET_ARC_RADIUS_M + 1);
    expect(pool.matrices[14]).toBe(0);
  });

  it("the swing vanishes toward the rim and toward the player, so an orb enters and lands in place", () => {
    const swingAt = (d: number): number => {
      const pool = poolWith([[d, 0]]);
      bendXpOrbs(pool, 0, 0);
      return Math.abs(pool.matrices[14]!);
    };
    expect(swingAt(XP_MAGNET_ARC_RADIUS_M - 0.01)).toBeLessThan(0.02);
    expect(swingAt(0.01)).toBeLessThan(0.02);
    expect(swingAt(XP_MAGNET_ARC_RADIUS_M / 2)).toBeGreaterThan(0.5);
  });

  it("the side follows the entity handle's parity, not the slot", () => {
    const sideOf = (id: number): number => {
      const pool = poolWith([[2, 0]]);
      pool.ids[0] = id;
      bendXpOrbs(pool, 0, 0);
      return Math.sign(pool.matrices[14]!);
    };
    expect(sideOf(10)).toBe(-sideOf(11));
  });
});

describe("R-28.12 run-end beat", () => {
  it("does nothing before it starts, and its length depends on the outcome", () => {
    const beat = createRunEndBeat();
    beat.step(1);
    expect(beat.timeScale).toBe(1);
    expect(beat.pushIn).toBe(0);
    expect(beat.done).toBe(false);
    expect(runEndBeatS(RUN_END_KIND.VICTORY)).toBe(RUN_END_BEAT_VICTORY_S);
    expect(runEndBeatS(RUN_END_KIND.DEFEAT)).toBe(RUN_END_BEAT_DEFEAT_S);
    expect(runEndBeatS(RUN_END_KIND.NONE)).toBe(0);
  });

  it("slows the clock to RUN_END_TIME_SCALE over RUN_END_SLOW_IN_S, then releases it at the end", () => {
    const beat = createRunEndBeat();
    beat.start(RUN_END_KIND.DEFEAT, false);
    expect(beat.timeScale).toBe(1);
    beat.step(RUN_END_SLOW_IN_S);
    expect(beat.timeScale).toBeCloseTo(RUN_END_TIME_SCALE, 6);
    beat.step(RUN_END_BEAT_DEFEAT_S);
    expect(beat.done).toBe(true);
    expect(beat.elapsedS).toBe(RUN_END_BEAT_DEFEAT_S);
    expect(beat.timeScale).toBe(1);
    expect(beat.pushIn).toBe(1);
  });

  it("the push-in rises monotonically from 0 to 1 across the beat", () => {
    const beat = createRunEndBeat();
    beat.start(RUN_END_KIND.VICTORY, false);
    let last = -1;
    for (let i = 0; i < 40; i += 1) {
      beat.step(RUN_END_BEAT_VICTORY_S / 30);
      expect(beat.pushIn).toBeGreaterThanOrEqual(last);
      last = beat.pushIn;
    }
    expect(last).toBe(1);
  });

  it("under reduced motion the clock is not slowed and nothing pushes in, but the beat still runs", () => {
    const beat = createRunEndBeat();
    beat.start(RUN_END_KIND.DEFEAT, true);
    beat.step(0.2);
    expect(beat.timeScale).toBe(1);
    expect(beat.pushIn).toBe(0);
    expect(beat.done).toBe(false);
    beat.step(RUN_END_BEAT_DEFEAT_S);
    expect(beat.done).toBe(true);
  });

  it("a second start is ignored and reset forgets the beat", () => {
    const beat = createRunEndBeat();
    beat.start(RUN_END_KIND.VICTORY, false);
    beat.step(0.2);
    beat.start(RUN_END_KIND.DEFEAT, false);
    expect(beat.kind).toBe(RUN_END_KIND.VICTORY);
    expect(beat.elapsedS).toBeCloseTo(0.2, 6);
    beat.reset();
    expect(beat.kind).toBe(RUN_END_KIND.NONE);
  });
});
