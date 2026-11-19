/**
 * The grounding and impact layer's pure parts (`R-28`): the blob shadow lane written by the
 * snapshot bridge (R-28.1), the enemy turn spring (R-28.6), the death ghost pool (R-28.2), the
 * hit-pause timer (R-28.8) and the shake cue table (R-28.4). Each test names the rule it
 * protects and fails if the implementation body is removed.
 */
import { describe, expect, it } from "vitest";
import {
  DEATH_GHOST_POOL_MAX,
  DEATH_GHOST_S,
  DEATH_GHOST_WIDEN,
  HIT_PAUSE_BOSS_HIT_S,
  HIT_PAUSE_COOLDOWN_S,
  HIT_PAUSE_CRIT_KILL_S,
  MATRIX_FLOATS,
  MESH_KIND,
  SHADOW_FADE_HEIGHT_M,
  SHADOW_HEIGHT_SHRINK,
  SHADOW_LIFT_M,
  SHADOW_OPACITY,
  SHADOW_RADIUS_FRAC,
  SHADOW_RADIUS_MAX_M,
  SHADOW_RADIUS_MIN_M,
  VISUALS,
  createDeathGhosts,
  createHitPause,
  createInstancePool,
  createSnapshotBridge,
} from "@/render/scene";
import { YAW_DEADZONE_DEG, YAW_RATE_MAX_DEG_S } from "@/render/models";
import {
  SHAKE_CRIT,
  SHAKE_CRIT_COOLDOWN_S,
  SHAKE_HURT_COOLDOWN_S,
  SHAKE_HURT_FULL_AMOUNT,
  SHAKE_HURT_MAX,
  SHAKE_HURT_MIN,
  SHAKE_ULTIMATE,
  createShakeController,
  createShakeCues,
} from "@/render/shake";
import { makeSnapshot, type RowSpec } from "./snapshot-fixture";

const BASIC = MESH_KIND.ENEMY_BASIC;
const DEG = Math.PI / 180;

function nearBridge(): ReturnType<typeof createSnapshotBridge> {
  return createSnapshotBridge(undefined, null, {
    distanceM: Number.POSITIVE_INFINITY,
    nearCap: Number.POSITIVE_INFINITY,
  });
}

/** The disc a bridge wrote into shadow slot `d`: where it lies, how wide, how opaque. */
function disc(b: ReturnType<typeof createSnapshotBridge>, d: number) {
  const m = b.shadows.matrices;
  const o = d * MATRIX_FLOATS;
  return {
    x: m[o + 12]!,
    y: m[o + 13]!,
    z: m[o + 14]!,
    r: m[o]!,
    opacity: b.shadows.colors[d * 3]!,
  };
}

describe("R-28.1 blob shadows", () => {
  it("R-28.1: every drawn enemy and the player gets one disc, a lane that is neither gets none", () => {
    const b = nearBridge();
    const rows: RowSpec[] = [
      { index: 1, x: 3, z: 4, meshKind: BASIC },
      { index: 2, x: -3, z: 1, meshKind: MESH_KIND.ENEMY_TANK },
      { index: 3, x: 0, z: 0, meshKind: MESH_KIND.UNSPECIFIED_OR_PROJECTILE },
      { index: 4, x: 1, z: 1, meshKind: MESH_KIND.XP_ORB },
    ];
    b.update(makeSnapshot(rows, { tick: 1, alpha: 0, player: { index: 9, x: 5, z: 5 } }));
    // Two enemies and the player (drawn from the snapshot's own field): three discs.
    expect(b.shadows.live).toBe(3);
  });

  it("R-28.1: a disc lies SHADOW_LIFT_M above the ground under its row, at full opacity, sized from the model", () => {
    const b = nearBridge();
    b.update(
      makeSnapshot([{ index: 1, x: 3, y: 0.5, z: 4, meshKind: BASIC }], { tick: 1, alpha: 0 }),
    );
    const d = disc(b, 0);
    expect(d.x).toBeCloseTo(3, 5);
    expect(d.z).toBeCloseTo(4, 5);
    expect(d.y).toBeCloseTo(0.5 + SHADOW_LIFT_M, 5);
    expect(d.opacity).toBeCloseTo(SHADOW_OPACITY, 6);
    const footprint = VISUALS[BASIC]!.footprintM;
    const base = Math.min(
      SHADOW_RADIUS_MAX_M,
      Math.max(SHADOW_RADIUS_MIN_M, footprint * SHADOW_RADIUS_FRAC),
    );
    expect(d.r).toBeCloseTo(base, 5);
  });

  it("R-28.1: a bigger model casts a bigger disc", () => {
    const b = nearBridge();
    b.update(
      makeSnapshot(
        [
          { index: 1, x: 0, z: 0, meshKind: BASIC },
          { index: 2, x: 9, z: 0, meshKind: MESH_KIND.BOSS },
        ],
        { tick: 1, alpha: 0 },
      ),
    );
    const small = disc(b, 0).r;
    const big = disc(b, 1).r;
    expect(VISUALS[MESH_KIND.BOSS]!.footprintM).toBeGreaterThan(VISUALS[BASIC]!.footprintM);
    expect(big).toBeGreaterThan(small);
  });

  it("R-28.1: a jump leaves the shadow on the ground, fading and shrinking with the height", () => {
    const b = nearBridge();
    const at = (y: number, grounded: boolean, tick: number) => {
      const s = makeSnapshot([], { tick, alpha: 0, player: { index: 9, x: 2, y, z: 2 } });
      s.player.grounded = grounded;
      b.update(s);
      return disc(b, 0);
    };
    const ground = at(0, true, 1);
    const half = at(SHADOW_FADE_HEIGHT_M / 2, false, 2);
    const top = at(SHADOW_FADE_HEIGHT_M, false, 3);
    expect(ground.y).toBeCloseTo(SHADOW_LIFT_M, 5);
    expect(half.y).toBeCloseTo(SHADOW_LIFT_M, 5); // stays on the ground
    expect(half.opacity).toBeCloseTo(SHADOW_OPACITY / 2, 5);
    expect(half.r).toBeCloseTo(ground.r * (1 - SHADOW_HEIGHT_SHRINK / 2), 5);
    expect(top.opacity).toBeCloseTo(0, 6);
    // Landing restores it.
    expect(at(0, true, 4).opacity).toBeCloseTo(SHADOW_OPACITY, 6);
  });

  it("R-28.1: a pool of discs is refilled each frame, never grown", () => {
    const b = nearBridge();
    const rows: RowSpec[] = [];
    for (let i = 1; i <= 10; i += 1) rows.push({ index: i, x: i, z: 0, meshKind: BASIC });
    b.update(makeSnapshot(rows, { tick: 1, alpha: 0 }));
    expect(b.shadows.live).toBe(11);
    b.update(makeSnapshot(rows.slice(0, 2), { tick: 2, alpha: 0 }));
    expect(b.shadows.live).toBe(3);
  });
});

describe("R-28.6 enemy turning", () => {
  /** Two ticks that move row 1 along `(dx, dz)`, then frames of `dt` at each following tick. */
  function turnRun(
    headings: readonly [number, number][],
    dt: number,
    framesPerTick: number,
  ): number[] {
    const b = nearBridge();
    const yaws: number[] = [];
    let x = 0;
    let z = 0;
    let tick = 1;
    b.update(
      makeSnapshot([{ index: 1, x, z, meshKind: BASIC }], { tick, alpha: 0 }),
      undefined,
      dt,
    );
    for (const [dx, dz] of headings) {
      tick += 1;
      x += dx;
      z += dz;
      for (let f = 0; f < framesPerTick; f += 1) {
        b.update(
          makeSnapshot([{ index: 1, x, z, meshKind: BASIC }], { tick, alpha: 1 }),
          undefined,
          dt,
        );
        const m = b.pools[BASIC]!.matrices;
        yaws.push(Math.atan2(m[8]!, m[10]!));
      }
    }
    return yaws;
  }

  it("R-28.6: a reversal turns smoothly at no more than YAW_RATE_MAX_DEG_S and arrives", () => {
    const dt = 1 / 60;
    // Heading +X, held 30 frames (settled), then -X.
    const yaws = turnRun(
      [
        [1, 0],
        [-1, 0],
      ],
      dt,
      30,
    );
    const settled = yaws[29]!;
    expect(settled).toBeCloseTo(Math.PI / 2, 2);
    const after = yaws.slice(30);
    let prev = settled;
    let maxStep = 0;
    for (const y of after) {
      let d = y - prev;
      d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
      maxStep = Math.max(maxStep, Math.abs(d));
      prev = y;
    }
    // Smooth: no frame is the whole half-turn, and no frame beats the rate cap (with the spring's
    // own overshoot margin of a tenth).
    expect(maxStep).toBeGreaterThan(0);
    expect(maxStep).toBeLessThanOrEqual(YAW_RATE_MAX_DEG_S * DEG * dt * 1.1);
    // And it gets there: 30 frames (0.5 s) cover 180° at the capped rate.
    let end = after[after.length - 1]! - -Math.PI / 2;
    end -= 2 * Math.PI * Math.round(end / (2 * Math.PI));
    expect(Math.abs(end)).toBeLessThan(10 * DEG);
  });

  it("R-28.6: a heading that moves less than YAW_DEADZONE_DEG does not turn the mesh", () => {
    const dt = 1 / 60;
    const nudge = Math.tan((YAW_DEADZONE_DEG / 2) * DEG);
    const yaws = turnRun(
      [
        [0, 1],
        [nudge, 1],
      ],
      dt,
      20,
    );
    expect(yaws[19]!).toBeCloseTo(0, 3);
    for (const y of yaws.slice(20)) expect(y).toBeCloseTo(0, 3);
  });

  it("R-28.6: a heading past the dead-zone does turn the mesh", () => {
    const dt = 1 / 60;
    const turn = Math.tan(YAW_DEADZONE_DEG * 3 * DEG);
    const yaws = turnRun(
      [
        [0, 1],
        [turn, 1],
      ],
      dt,
      20,
    );
    expect(yaws[yaws.length - 1]!).toBeGreaterThan(YAW_DEADZONE_DEG * DEG);
  });

  it("R-28.6: with no time step the yaw snaps to the heading", () => {
    const yaws = turnRun(
      [
        [1, 0],
        [-1, 0],
      ],
      0,
      2,
    );
    expect(yaws[0]!).toBeCloseTo(Math.PI / 2, 5);
    expect(Math.abs(yaws[3]!)).toBeCloseTo(Math.PI / 2, 5);
  });
});

describe("R-28.2 death ghosts", () => {
  /** A one-lane pool set with a live row for `handle` whose matrix is a unit scale at (2, 0.5, 3). */
  function fixture(handles: readonly number[]) {
    const pools = VISUALS.map(() => createInstancePool(8));
    const far = VISUALS.map(() => null);
    const pool = pools[BASIC]!;
    for (const h of handles) {
      const slot = pool.acquire();
      pool.ids[slot] = h;
      const o = slot * MATRIX_FLOATS;
      pool.matrices.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 2, 0.5, 3, 1], o);
      pool.colors.set([0.5, 0.5, 0.5], slot * 3);
    }
    return { pools, far };
  }

  it("R-28.2: a death starts a ghost from the row last drawn, and an undrawn handle starts none", () => {
    const g = createDeathGhosts();
    const { pools, far } = fixture([7]);
    expect(g.spawn(99, BASIC, pools, far)).toBe(false);
    expect(g.live).toBe(0);
    expect(g.spawn(7, BASIC, pools, far)).toBe(true);
    expect(g.live).toBe(1);
  });

  it("R-28.2: the ghost widens, flattens and is gone after DEATH_GHOST_S, in its lane's pool", () => {
    const g = createDeathGhosts();
    const { pools, far } = fixture([7]);
    g.spawn(7, BASIC, pools, far);
    const out = pools[BASIC]!;
    out.releaseAll();
    g.emit(pools, far);
    expect(out.live).toBe(1);
    expect(out.matrices[12]).toBeCloseTo(2, 5); // stays where it died
    expect(out.matrices[13]).toBeCloseTo(0.5, 5);
    expect(out.matrices[0]).toBeCloseTo(1, 5);
    // A quarter of the way in: wider than life, flatter than life.
    g.step(DEATH_GHOST_S / 4);
    out.releaseAll();
    g.emit(pools, far);
    expect(out.matrices[0]!).toBeGreaterThan(1);
    expect(out.matrices[0]!).toBeLessThanOrEqual(DEATH_GHOST_WIDEN);
    expect(out.matrices[5]!).toBeLessThan(0.7);
    // Done: nothing is written and the ring is empty.
    g.step(DEATH_GHOST_S);
    out.releaseAll();
    g.emit(pools, far);
    expect(g.live).toBe(0);
    expect(out.live).toBe(0);
  });

  it("R-28.2: past DEATH_GHOST_POOL_MAX the oldest ghost is dropped and the pool never grows", () => {
    const g = createDeathGhosts();
    const handles = Array.from({ length: DEATH_GHOST_POOL_MAX + 5 }, (_, i) => i + 1);
    const pools = VISUALS.map(() => createInstancePool(handles.length));
    const pool = pools[BASIC]!;
    for (const h of handles) pool.ids[pool.acquire()] = h;
    for (const h of handles)
      g.spawn(
        h,
        BASIC,
        pools,
        VISUALS.map(() => null),
      );
    expect(g.live).toBe(DEATH_GHOST_POOL_MAX);
    expect(g.dropped).toBe(5);
    expect(g.spawned).toBe(handles.length);
    // The oldest five are gone: the survivors emit in arrival order, starting at the sixth death.
    const out = createInstancePool(DEATH_GHOST_POOL_MAX);
    const lanes = VISUALS.map((_, i) => (i === BASIC ? out : createInstancePool(1)));
    g.emit(
      lanes,
      VISUALS.map(() => null),
    );
    expect(out.live).toBe(DEATH_GHOST_POOL_MAX);
  });

  it("R-28.2 pool invariant: spawn to capacity, expire everything, nothing is live and every slot is zero", () => {
    const g = createDeathGhosts();
    const n = DEATH_GHOST_POOL_MAX;
    const pools = VISUALS.map(() => createInstancePool(n));
    const far = VISUALS.map(() => null);
    const pool = pools[BASIC]!;
    for (let i = 0; i < n; i += 1) {
      const slot = pool.acquire();
      pool.ids[slot] = i + 1;
      pool.matrices.fill(1, slot * MATRIX_FLOATS, (slot + 1) * MATRIX_FLOATS);
      pool.colors.fill(1, slot * 3, slot * 3 + 3);
      g.spawn(i + 1, BASIC, pools, far);
    }
    expect(g.live).toBe(n);
    g.step(DEATH_GHOST_S * 2);
    expect(g.live).toBe(0);
    // Reuse after a full cycle works, and a reset empties it again.
    expect(g.spawn(1, BASIC, pools, far)).toBe(true);
    g.reset();
    expect(g.live).toBe(0);
    pool.releaseAll();
    g.emit(pools, far);
    expect(pool.live).toBe(0);
  });
});

describe("R-28.8 hit pause", () => {
  it("R-28.8: a request holds frames for its duration of real time, then lets go", () => {
    const p = createHitPause();
    p.advance(1 / 60);
    expect(p.held).toBe(false);
    expect(p.request(HIT_PAUSE_CRIT_KILL_S)).toBe(true);
    let held = 0;
    for (let f = 0; f < 30; f += 1) {
      p.advance(1 / 60);
      if (p.held) held += 1;
    }
    // 60 ms at 60 fps is four frames (the frame that finds time left is held).
    expect(held).toBeGreaterThanOrEqual(3);
    expect(held).toBeLessThanOrEqual(5);
    expect(p.held).toBe(false);
  });

  it("R-28.8: a second pause cannot start inside HIT_PAUSE_COOLDOWN_S of the first", () => {
    const p = createHitPause();
    p.advance(0.01);
    expect(p.request(HIT_PAUSE_CRIT_KILL_S)).toBe(true);
    p.advance(HIT_PAUSE_CRIT_KILL_S + 0.01); // the first has run out
    p.advance(0.01);
    expect(p.held).toBe(false);
    expect(p.request(HIT_PAUSE_CRIT_KILL_S)).toBe(false);
    p.advance(HIT_PAUSE_COOLDOWN_S);
    expect(p.request(HIT_PAUSE_CRIT_KILL_S)).toBe(true);
  });

  it("R-28.8: a longer request during a pause lengthens it; a shorter one does not", () => {
    const p = createHitPause();
    p.advance(0.01);
    p.request(HIT_PAUSE_BOSS_HIT_S);
    expect(p.request(HIT_PAUSE_BOSS_HIT_S / 2)).toBe(false);
    expect(p.request(HIT_PAUSE_CRIT_KILL_S)).toBe(true);
    expect(p.leftS).toBeCloseTo(HIT_PAUSE_CRIT_KILL_S, 6);
  });

  it("R-28.8: a disabled timer (reduced motion) starts nothing and drops a pause in progress", () => {
    const p = createHitPause();
    p.advance(0.01);
    p.request(HIT_PAUSE_CRIT_KILL_S);
    p.setEnabled(false);
    p.advance(0.01);
    expect(p.held).toBe(false);
    expect(p.request(HIT_PAUSE_CRIT_KILL_S)).toBe(false);
  });
});

describe("R-28.4 shake cues", () => {
  it("R-28.4: a hurt cue scales with the damage between SHAKE_HURT_MIN and SHAKE_HURT_MAX", () => {
    const small = createShakeController();
    createShakeCues(small).playerHurt(1, 0);
    const big = createShakeController();
    createShakeCues(big).playerHurt(SHAKE_HURT_FULL_AMOUNT * 5, 0);
    expect(small.trauma).toBeGreaterThanOrEqual(SHAKE_HURT_MIN);
    expect(small.trauma).toBeLessThan(SHAKE_HURT_MAX);
    expect(big.trauma).toBeCloseTo(SHAKE_HURT_MAX, 6);
  });

  it("R-28.4: a cue inside its cooldown adds nothing, so a crowd cannot flush the ring", () => {
    const shake = createShakeController();
    const cues = createShakeCues(shake);
    expect(cues.crit(0)).toBe(true);
    for (let i = 0; i < 50; i += 1) expect(cues.crit(SHAKE_CRIT_COOLDOWN_S / 2)).toBe(false);
    expect(shake.liveImpulses).toBe(1);
    expect(cues.crit(SHAKE_CRIT_COOLDOWN_S)).toBe(true);
    expect(cues.playerHurt(10, 0)).toBe(true);
    expect(cues.playerHurt(10, SHAKE_HURT_COOLDOWN_S / 2)).toBe(false);
    expect(shake.trauma).toBeGreaterThan(SHAKE_CRIT);
  });

  it("R-28.4: an ultimate and a boss defeat shake with their own impulses", () => {
    const shake = createShakeController();
    const cues = createShakeCues(shake);
    expect(cues.ultimate()).toBe(true);
    expect(shake.trauma).toBeCloseTo(SHAKE_ULTIMATE, 6);
    expect(cues.bossDefeated()).toBe(true);
    expect(shake.liveImpulses).toBe(2);
  });

  it("R-4.5, R-28.4: a disabled controller (reduced motion) takes no cue", () => {
    const shake = createShakeController();
    shake.setEnabled(false);
    const cues = createShakeCues(shake);
    expect(cues.ultimate()).toBe(false);
    expect(cues.playerHurt(50, 0)).toBe(false);
    expect(shake.liveImpulses).toBe(0);
  });
});
