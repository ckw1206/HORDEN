/**
 * The run-end beat in a crowd (`R-28.14`; `DECISIONS.md` D-547): the camera rises and the crowd
 * around the fallen player is shrunk away, so at the end of the beat the player is not covered by
 * enemies, on both maps. Each test fails if the matching code is removed.
 */
import { describe, expect, it } from "vitest";
import { MAP_DEFS, requireRegion } from "@/content/maps";
import { MESH_KIND } from "@/core/contracts";
import { allocHandle } from "@/core/ecs";
import { createSnapshotBridge } from "@/render/scene";
import { makeSnapshot } from "./snapshot-fixture";
import {
  CAMERA_CONFIG,
  RUN_END_CLEAR_INNER_M,
  RUN_END_CLEAR_OUTER_M,
  RUN_END_PITCH_RAD,
  clearCrowdAround,
  clearedHeadY,
  headInSnapshot,
  createCrowdClear,
  createHeadLookup,
  createCameraRig,
  createRunEndBeat,
  RUN_END_KIND,
} from "@/render/scene";
import { createInstancePool, MATRIX_FLOATS, type InstancePool } from "@/render/scene/instance-pool";
import { VISUALS, visualIndexForMeshKind } from "@/render/scene/visuals";

const dt = 1 / 60;
const CROWD_LANE = VISUALS.findIndex((v) => v.cls === "enemy" && !v.boss);
const NONE: (InstancePool | null)[] = [];
const BODY_R_M = 1;
const BODY_Y_M = 1;
const BOSS_LANE = VISUALS.findIndex((v) => v.cls === "enemy" && v.boss);

/**
 * A crowd of unit-scale bodies packed shoulder to shoulder in rings around the origin. A body is a
 * sphere {@link BODY_R_M} across at {@link BODY_Y_M}: the size of the crawlers in the real-run
 * frames (`artifacts/run-end-camera/`), where one stands taller than the player's chest.
 */
function packedCrowd(): InstancePool {
  const pool = createInstancePool(600);
  const rings = [0.8, 1.8, 2.8, 3.8, 4.8, 5.8];
  for (const r of rings) {
    const n = Math.floor((2 * Math.PI * r) / 0.7);
    for (let i = 0; i < n; i += 1) {
      const slot = pool.acquire();
      expect(slot).toBeGreaterThanOrEqual(0);
      const o = slot * MATRIX_FLOATS;
      const a = (i / n) * 2 * Math.PI;
      pool.matrices.fill(0, o, o + MATRIX_FLOATS);
      pool.matrices[o] = 1;
      pool.matrices[o + 5] = 1;
      pool.matrices[o + 10] = 1;
      pool.matrices[o + 12] = Math.cos(a) * r;
      pool.matrices[o + 14] = Math.sin(a) * r;
      pool.matrices[o + 15] = 1;
    }
  }
  return pool;
}

function poolsWith(pool: InstancePool, lane = CROWD_LANE): (InstancePool | null)[] {
  const pools: (InstancePool | null)[] = VISUALS.map(() => null);
  pools[lane] = pool;
  return pools;
}

/** Is the segment eye -> chest cut by any body still standing (a sphere the size of its scale)? */
function covered(pose: { eyeX: number; eyeY: number; eyeZ: number }, pool: InstancePool): number {
  const chest = [0, 0.9, 0];
  const d = [chest[0]! - pose.eyeX, chest[1]! - pose.eyeY, chest[2]! - pose.eyeZ];
  const len2 = d[0]! * d[0]! + d[1]! * d[1]! + d[2]! * d[2]!;
  let hits = 0;
  for (let s = 0; s < pool.live; s += 1) {
    const o = s * MATRIX_FLOATS;
    const scale = Math.hypot(pool.matrices[o]!, pool.matrices[o + 1]!, pool.matrices[o + 2]!);
    if (scale < 1e-3) continue;
    const c = [pool.matrices[o + 12]!, BODY_Y_M * scale, pool.matrices[o + 14]!];
    const t = Math.min(
      1,
      Math.max(
        0,
        ((c[0]! - pose.eyeX) * d[0]! + (c[1]! - pose.eyeY) * d[1]! + (c[2]! - pose.eyeZ) * d[2]!) /
          len2,
      ),
    );
    const px = pose.eyeX + d[0]! * t - c[0]!;
    const py = pose.eyeY + d[1]! * t - c[1]!;
    const pz = pose.eyeZ + d[2]! * t - c[2]!;
    if (Math.hypot(px, py, pz) < BODY_R_M * scale) hits += 1;
  }
  return hits;
}

/** The rig settled at the origin with a map's solids loaded, then taken to `progress` of the beat. */
function endPose(mapIndex: number, progress: number, aimPitch = 0.1) {
  const map = MAP_DEFS[mapIndex]!;
  const region = requireRegion(map.regionOrder[0]!);
  const solids = [...region.elevation, ...region.obstacles];
  const boxes = new Float64Array(solids.length * 6);
  solids.forEach((e, i) => {
    boxes.set(
      [e.aabb.minX, e.aabb.minY, e.aabb.minZ, e.aabb.maxX, e.aabb.maxY, e.aabb.maxZ],
      i * 6,
    );
  });
  const rig = createCameraRig({ lookAheadM: 0 });
  rig.setColliders(boxes, solids.length, 0);
  for (let i = 0; i < 60; i += 1) rig.update(dt, 0, 0, 0, 0, aimPitch);
  rig.setRunEnd(progress, false, 0, 0);
  for (let i = 0; i < 240; i += 1) rig.update(dt, 0, 0, 0, 0, aimPitch);
  return rig.pose;
}

describe("R-28.14 the fallen player is not covered by the crowd at the end of the beat", () => {
  for (let m = 0; m < MAP_DEFS.length; m += 1) {
    const id = MAP_DEFS[m]!.id;

    it(`${id}: a packed crowd covers the player before the beat, and does not at its end`, () => {
      const before = endPose(m, 0);
      const crowd = packedCrowd();
      expect(
        covered(before, crowd),
        "the control: the packed crowd hides the player",
      ).toBeGreaterThan(0);

      const after = endPose(m, 1);
      const pools = poolsWith(crowd);
      clearCrowdAround(pools, NONE, null, null, 0, 0, 1);
      expect(covered(after, crowd), "no body left between the eye and the player").toBe(0);
    });

    it(`${id}: the rise alone is not enough, and the clearing alone is not enough`, () => {
      const risen = endPose(m, 1);
      expect(covered(risen, packedCrowd()), "rise without clearing").toBeGreaterThan(0);
      const cleared = packedCrowd();
      clearCrowdAround(poolsWith(cleared), NONE, null, null, 0, 0, 1);
      expect(covered(endPose(m, 0), cleared), "clearing without the rise").toBeGreaterThan(0);
    });
  }

  it("the eye rises to RUN_END_PITCH_RAD over the beat and never looks lower than it did", () => {
    const rest = endPose(0, 0);
    const end = endPose(0, 1);
    const elevation = (p: { eyeY: number; pivotY: number; distance: number }): number =>
      Math.asin((p.eyeY - p.pivotY) / p.distance);
    expect(elevation(rest)).toBeLessThan(RUN_END_PITCH_RAD - 0.3);
    expect(elevation(end)).toBeCloseTo(RUN_END_PITCH_RAD, 1);
    // An eye already looking down from above that angle is not pulled down to it.
    const steep = endPose(0, 1, 1.1);
    expect(elevation(steep)).toBeGreaterThan(RUN_END_PITCH_RAD);
  });
});

describe("R-28.14 clearedHeadY", () => {
  it("puts a cleared body's head at the same share of its height, and a whole body's at its full height", () => {
    expect(clearedHeadY(2, 1.8, 1)).toBeCloseTo(3.8, 6);
    expect(clearedHeadY(2, 1.8, 0.5)).toBeCloseTo(2.9, 6);
    expect(clearedHeadY(2, 1.8, 0)).toBeCloseTo(2, 6);
  });
});

describe("R-28.14 headInSnapshot", () => {
  it("places a cleared enemy's head at its shrunk height, a whole one's at full height, and never shrinks the player", () => {
    const meshKind = MESH_KIND.ENEMY_BASIC;
    const snap = makeSnapshot(
      [
        { index: 3, x: 1, y: 0.5, z: 2, meshKind },
        { index: 4, x: 5, y: 0.5, z: 6, meshKind },
      ],
      { tick: 1, alpha: 0, player: { index: 9, x: 7, y: 0.25, z: 8 } },
    );
    const cleared = snap.entityHandles[0]!;
    const whole = snap.entityHandles[1]!;
    const scaleOf = (handle: number): number => (handle === whole ? 1 : 0.25);
    const visual = VISUALS[visualIndexForMeshKind(meshKind)]!;
    const fullM = visual.liftM + visual.heightM;
    const out = { x: 0, y: 0, z: 0, index: 0 };

    expect(headInSnapshot(snap, cleared, scaleOf, out)).toBe(true);
    expect(out).toEqual({ x: 1, y: expect.closeTo(0.5 + fullM * 0.25, 6), z: 2, index: 3 });
    expect(headInSnapshot(snap, whole, scaleOf, out)).toBe(true);
    expect(out.y).toBeCloseTo(0.5 + fullM, 6);
    expect(headInSnapshot(snap, snap.player.handle, () => 0, out)).toBe(true);
    const player = VISUALS[MESH_KIND.PLAYER]!;
    expect(out.y).toBeCloseTo(0.25 + player.liftM + player.heightM, 6);
    expect(headInSnapshot(snap, 12345, scaleOf, out)).toBe(false);
  });

  it("createHeadLookup anchors a hit at the head the clearing has shrunk, and at full height once it is cleared away", () => {
    const meshKind = MESH_KIND.ENEMY_BASIC;
    const snap = makeSnapshot([{ index: 3, x: 0, y: 0.5, z: 0, meshKind }], {
      tick: 1,
      alpha: 0,
      player: { index: 9, x: 40, y: 0.25, z: 40 },
    });
    const handle = snap.entityHandles[0]!;
    const visual = VISUALS[visualIndexForMeshKind(meshKind)]!;
    const fullM = visual.liftM + visual.heightM;

    const pool = createInstancePool(1);
    const slot = pool.acquire();
    pool.ids[slot] = handle;
    const o = slot * MATRIX_FLOATS;
    const stand = (): void => {
      pool.matrices.fill(0, o, o + MATRIX_FLOATS);
      pool.matrices[o] = 1;
      pool.matrices[o + 5] = 1;
      pool.matrices[o + 10] = 1;
      pool.matrices[o + 15] = 1;
    };
    stand();
    const crowdClear = createCrowdClear();
    const headIn = createHeadLookup(crowdClear);
    const out = { x: 0, y: 0, z: 0, index: 0 };

    expect(headIn(snap, handle, out)).toBe(true);
    expect(out.y, "no clearing yet: whole size").toBeCloseTo(0.5 + fullM, 6);

    clearCrowdAround(poolsWith(pool), NONE, null, crowdClear, 0, 0, 1);
    expect(headIn(snap, handle, out)).toBe(true);
    expect(out.y, "cleared to nothing: the head is at the base").toBeCloseTo(0.5, 6);

    stand();
    clearCrowdAround(poolsWith(pool), NONE, null, crowdClear, 0, 0, 0);
    expect(headIn(snap, handle, out)).toBe(true);
    expect(out.y, "clearing over: whole size again").toBeCloseTo(0.5 + fullM, 6);
  });
});

describe("R-28.14 clearCrowdAround", () => {
  it("shrinks rows inside the inner distance to nothing at full progress, eases out to the outer one, and leaves the rest whole", () => {
    const pool = createInstancePool(4);
    const put = (x: number): number => {
      const slot = pool.acquire();
      const o = slot * MATRIX_FLOATS;
      pool.matrices[o] = 1;
      pool.matrices[o + 5] = 1;
      pool.matrices[o + 10] = 1;
      pool.matrices[o + 12] = x;
      pool.matrices[o + 15] = 1;
      return o;
    };
    const near = put(RUN_END_CLEAR_INNER_M - 0.5);
    const mid = put((RUN_END_CLEAR_INNER_M + RUN_END_CLEAR_OUTER_M) / 2);
    const far = put(RUN_END_CLEAR_OUTER_M + 0.1);
    const pools = poolsWith(pool);
    expect(clearCrowdAround(pools, NONE, null, null, 0, 0, 0), "no beat, no change").toBe(0);
    expect(pool.matrices[near]).toBe(1);
    expect(clearCrowdAround(pools, NONE, null, null, 0, 0, 1)).toBe(2);
    expect(pool.matrices[near]).toBe(0);
    expect(pool.matrices[near + 5]).toBe(0);
    expect(pool.matrices[near + 12], "the row's position is untouched").toBeCloseTo(
      RUN_END_CLEAR_INNER_M - 0.5,
      5,
    );
    expect(pool.matrices[mid]).toBeCloseTo(0.5, 5);
    expect(pool.matrices[far]).toBe(1);
  });

  it("R-28.14: the factor table holds this frame's factors only, so a body that left the ring is whole again", () => {
    const pool = createInstancePool(1);
    const slot = pool.acquire();
    const handle = 2 ** 32 + 7;
    pool.ids[slot] = handle;
    const place = (x: number): void => {
      const o = slot * MATRIX_FLOATS;
      pool.matrices.fill(0, o, o + MATRIX_FLOATS);
      pool.matrices[o] = 1;
      pool.matrices[o + 5] = 1;
      pool.matrices[o + 10] = 1;
      pool.matrices[o + 12] = x;
      pool.matrices[o + 15] = 1;
    };
    const table = createCrowdClear();
    const pools = poolsWith(pool);
    place(RUN_END_CLEAR_INNER_M - 0.5);
    clearCrowdAround(pools, NONE, null, table, 0, 0, 1);
    expect(table.scaleOf(handle), "cleared inside the ring").toBe(0);
    // Knocked out past the ring the next frame, the beat still running.
    place(RUN_END_CLEAR_OUTER_M + 1);
    clearCrowdAround(pools, NONE, null, table, 0, 0, 1);
    expect(table.scaleOf(handle), "drawn whole, so everything drawn for it is whole").toBe(1);
    // And with no progress at all (a beat that has not pushed in).
    place(RUN_END_CLEAR_INNER_M - 0.5);
    clearCrowdAround(pools, NONE, null, table, 0, 0, 1);
    place(RUN_END_CLEAR_INNER_M - 0.5);
    clearCrowdAround(pools, NONE, null, table, 0, 0, 0);
    expect(table.scaleOf(handle)).toBe(1);
  });

  it("R-28.14: a handle is cleared for its generation only, and the null handle is never cleared", () => {
    const pool = createInstancePool(2);
    const place = (slot: number, x: number): void => {
      const o = slot * MATRIX_FLOATS;
      pool.matrices[o] = 1;
      pool.matrices[o + 5] = 1;
      pool.matrices[o + 10] = 1;
      pool.matrices[o + 12] = x;
      pool.matrices[o + 15] = 1;
    };
    const first = pool.acquire();
    const ghost = pool.acquire();
    pool.ids[first] = allocHandle(5, 0);
    pool.ids[ghost] = 0;
    place(first, RUN_END_CLEAR_INNER_M - 0.5);
    place(ghost, RUN_END_CLEAR_INNER_M - 0.5);
    const table = createCrowdClear();
    clearCrowdAround(poolsWith(pool), NONE, null, table, 0, 0, 1);
    expect(table.scaleOf(allocHandle(5, 0)), "the cleared body").toBe(0);
    expect(table.scaleOf(allocHandle(5, 1)), "the slot's next occupant is not it").toBe(1);
    expect(table.scaleOf(0), "a row with no handle (a death ghost) leaves no factor").toBe(1);
  });

  it("leaves a boss lane and a non-crowd lane alone, and skips an absent far pool", () => {
    const pool = createInstancePool(1);
    const o = pool.acquire() * MATRIX_FLOATS;
    pool.matrices[o] = 1;
    pool.matrices[o + 15] = 1;
    expect(BOSS_LANE).toBeGreaterThanOrEqual(0);
    expect(clearCrowdAround(poolsWith(pool, BOSS_LANE), NONE, null, null, 0, 0, 1)).toBe(0);
    const xp = visualIndexForMeshKind(MESH_KIND.XP_ORB);
    expect(clearCrowdAround(poolsWith(pool, xp), NONE, null, null, 0, 0, 1)).toBe(0);
    expect(
      clearCrowdAround(
        VISUALS.map(() => null),
        NONE,
        null,
        null,
        0,
        0,
        1,
      ),
    ).toBe(0);
    expect(pool.matrices[o]).toBe(1);
  });
});

describe("R-28.14 a cleared body leaves no shadow behind", () => {
  /** The ground-plane width of the shadow disc centred at `(x, z)`, or -1 when there is none. */
  function shadowWidthAt(shadows: InstancePool, x: number, z: number, nth = 0): number {
    let seen = 0;
    for (let s = 0; s < shadows.live; s += 1) {
      const o = s * MATRIX_FLOATS;
      if (
        shadows.matrices[o + 12] !== Math.fround(x) ||
        shadows.matrices[o + 14] !== Math.fround(z)
      )
        continue;
      if (seen++ < nth) continue;
      return Math.hypot(shadows.matrices[o]!, shadows.matrices[o + 1]!, shadows.matrices[o + 2]!);
    }
    return -1;
  }

  const BASIC = MESH_KIND.ENEMY_BASIC;
  const inner = RUN_END_CLEAR_INNER_M - 0.5;
  const mid = (RUN_END_CLEAR_INNER_M + RUN_END_CLEAR_OUTER_M) / 2;
  const outside = RUN_END_CLEAR_OUTER_M + 1;

  function drawn() {
    const bridge = createSnapshotBridge();
    const row = (index: number, x: number, z: number) => ({ index, x, z, meshKind: BASIC });
    bridge.update(
      makeSnapshot(
        [
          row(1, inner, 0),
          row(2, mid, 0),
          row(3, outside, 0),
          row(4, -inner, 0),
          row(5, -inner, 0),
        ],
        { tick: 1, alpha: 0, player: { index: 9999, x: 0, z: 0 } },
      ),
    );
    return bridge;
  }

  it("shrinks each cleared body's shadow by the factor that shrinks the body, and nothing else's", () => {
    const bridge = drawn();
    const before = {
      inner: shadowWidthAt(bridge.shadows, inner, 0),
      mid: shadowWidthAt(bridge.shadows, mid, 0),
      outside: shadowWidthAt(bridge.shadows, outside, 0),
      player: shadowWidthAt(bridge.shadows, 0, 0),
    };
    for (const w of Object.values(before)) expect(w, "every row has a shadow").toBeGreaterThan(0);
    const bodyScale = (x: number): number => {
      const pool = bridge.pools[BASIC]!;
      for (let s = 0; s < pool.live; s += 1) {
        if (pool.matrices[s * MATRIX_FLOATS + 12] === Math.fround(x))
          return Math.hypot(...[0, 1, 2].map((i) => pool.matrices[s * MATRIX_FLOATS + i]!));
      }
      return -1;
    };
    const bodyBefore = { inner: bodyScale(inner), mid: bodyScale(mid) };

    expect(clearCrowdAround(bridge.pools, bridge.farPools, bridge.shadows, null, 0, 0, 1)).toBe(4);

    expect(bodyScale(inner)).toBeCloseTo(0, 6);
    expect(shadowWidthAt(bridge.shadows, inner, 0), "inner shadow gone with its body").toBeCloseTo(
      0,
      6,
    );
    const k = bodyScale(mid) / bodyBefore.mid;
    expect(k, "the mid body is partly shrunk").toBeGreaterThan(0.1);
    expect(k).toBeLessThan(0.9);
    expect(
      shadowWidthAt(bridge.shadows, mid, 0) / before.mid,
      "same factor as its body",
    ).toBeCloseTo(k, 5);
    expect(shadowWidthAt(bridge.shadows, outside, 0)).toBeCloseTo(before.outside, 6);
    expect(shadowWidthAt(bridge.shadows, 0, 0), "the player's shadow stays").toBeCloseTo(
      before.player,
      6,
    );
    expect(bodyBefore.inner).toBeGreaterThan(0);
    // Two bodies stacked on one spot take one shadow each.
    expect(shadowWidthAt(bridge.shadows, -inner, 0, 0)).toBeCloseTo(0, 6);
    expect(shadowWidthAt(bridge.shadows, -inner, 0, 1)).toBeCloseTo(0, 6);
  });

  it("does not touch a shadow when no shadow buffer is handed in, or at no progress", () => {
    const bridge = drawn();
    const w = shadowWidthAt(bridge.shadows, inner, 0);
    clearCrowdAround(bridge.pools, bridge.farPools, null, null, 0, 0, 1);
    expect(shadowWidthAt(bridge.shadows, inner, 0)).toBe(w);
    const fresh = drawn();
    clearCrowdAround(fresh.pools, fresh.farPools, fresh.shadows, null, 0, 0, 0);
    expect(shadowWidthAt(fresh.shadows, inner, 0)).toBe(w);
  });
});

describe("R-28.14 the beat's clock", () => {
  it("a defeat beat started at the player's death has pushed in by the next frame, before any RUN_RESULTS", () => {
    const beat = createRunEndBeat();
    expect(beat.pushIn).toBe(0);
    beat.start(RUN_END_KIND.DEFEAT, false);
    beat.step(dt);
    expect(beat.pushIn).toBeGreaterThan(0);
    expect(beat.timeScale).toBeLessThan(1);
    expect(CAMERA_CONFIG.distanceM).toBeGreaterThan(0);
    // A second start (the session reaching RUN_RESULTS) does not restart it.
    const at = beat.elapsedS;
    beat.start(RUN_END_KIND.DEFEAT, false);
    expect(beat.elapsedS).toBe(at);
  });
});
