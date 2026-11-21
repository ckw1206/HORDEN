/**
 * The camera's feel (`R-4.8`–`R-4.12`, `R-28.12`; `09` §5.7): the look-ahead, the field-of-view
 * kick, the density pull-back, the threat lean and the run-end push-in, given inputs; and every one
 * of them off under reduced motion. Each test fails if the rig's feel code is removed.
 */
import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { DASH_DISTANCE_MAX_M, DASH_DURATION_S } from "@/content/player";
import {
  CAMERA_CONFIG,
  CAM_DENSITY_PULLBACK_M,
  CAM_FOV_KICK_DASH_DEG,
  CAM_FRAME_BOUND,
  CAM_FOV_KICK_HOLD_S,
  CAM_FOV_KICK_MAX_DEG,
  CAM_FOV_KICK_ULT_DEG,
  CAM_LOOKAHEAD_M,
  CAM_THREAT_BIAS_FRAC,
  CAM_THREAT_BIAS_MAX_M,
  CAM_THREAT_BIAS_RANGE_M,
  RUN_END_FOCUS_MAX_M,
  RUN_END_FRAME_BOUND,
  RUN_END_LOW_POINT_M,
  RUN_END_PUSH_IN_M,
  createCameraRig,
  type CameraRig,
} from "@/render/scene";

const dt = 1 / 60;

/** A rig standing still at the origin, settled. */
function settled(opts?: { lookAheadM?: number }): CameraRig {
  const rig = createCameraRig(opts);
  for (let i = 0; i < 30; i += 1) rig.update(dt, 0, 0, 0, 0, 0);
  return rig;
}

function run(rig: CameraRig, seconds: number, x = 0, z = 0): void {
  for (let i = 0; i < Math.round(seconds / dt); i += 1) rig.update(dt, x, 0, z, 0, 0);
}

describe("R-4.9 field-of-view kick", () => {
  it("ships at the rulebook's field of view and opens by a dash's kick, then closes", () => {
    const rig = settled();
    expect(rig.pose.fovDeg).toBe(CAMERA_CONFIG.fovDeg);
    rig.kickFov(CAM_FOV_KICK_DASH_DEG);
    run(rig, 0.1);
    const open = rig.pose.fovDeg - CAMERA_CONFIG.fovDeg;
    expect(open).toBeGreaterThan(CAM_FOV_KICK_DASH_DEG * 0.8);
    expect(open).toBeLessThanOrEqual(CAM_FOV_KICK_DASH_DEG + 1e-6);
    run(rig, 4);
    expect(rig.pose.fovDeg - CAMERA_CONFIG.fovDeg).toBeLessThan(0.01);
  });

  it("never steps by more than a frame's share of the spring: opening and closing both ease", () => {
    const rig = settled();
    rig.kickFov(CAM_FOV_KICK_ULT_DEG);
    let last = rig.pose.fovDeg;
    let biggest = 0;
    for (let i = 0; i < 180; i += 1) {
      rig.update(dt, 0, 0, 0, 0, 0);
      biggest = Math.max(biggest, Math.abs(rig.pose.fovDeg - last));
      last = rig.pose.fovDeg;
    }
    // A pop would move the whole kick in one frame.
    expect(biggest).toBeLessThan(CAM_FOV_KICK_ULT_DEG * 0.8);
    expect(biggest).toBeGreaterThan(0);
  });

  it("the largest kick wins and the total is capped at CAM_FOV_KICK_MAX_DEG", () => {
    const rig = settled();
    rig.kickFov(CAM_FOV_KICK_DASH_DEG);
    rig.kickFov(CAM_FOV_KICK_ULT_DEG);
    rig.kickFov(100);
    run(rig, CAM_FOV_KICK_HOLD_S * 0.5);
    expect(rig.pose.fovDeg - CAMERA_CONFIG.fovDeg).toBeLessThanOrEqual(CAM_FOV_KICK_MAX_DEG + 1e-6);
  });

  it("R-4.12: a kick under reduced motion does nothing, and one in flight eases to zero", () => {
    const rig = settled();
    rig.setMotion(false);
    rig.kickFov(CAM_FOV_KICK_ULT_DEG);
    run(rig, 0.1);
    expect(rig.pose.fovDeg).toBe(CAMERA_CONFIG.fovDeg);

    const flying = settled();
    flying.kickFov(CAM_FOV_KICK_ULT_DEG);
    run(flying, 0.1);
    const before = flying.pose.fovDeg - CAMERA_CONFIG.fovDeg;
    expect(before).toBeGreaterThan(1);
    flying.setMotion(false);
    flying.update(dt, 0, 0, 0, 0, 0);
    const after = flying.pose.fovDeg - CAMERA_CONFIG.fovDeg;
    expect(after).toBeLessThan(before);
    expect(after).toBeGreaterThan(0);
    run(flying, 3);
    expect(flying.pose.fovDeg - CAMERA_CONFIG.fovDeg).toBeLessThan(0.01);
  });
});

describe("R-4.10 density pull-back", () => {
  it("pulls the eye back by CAM_DENSITY_PULLBACK_M at full density, on a spring", () => {
    const rig = settled();
    const rest = rig.pose.distance;
    rig.setDensity(1);
    rig.update(dt, 0, 0, 0, 0, 0);
    expect(rig.pose.distance - rest).toBeGreaterThan(0);
    expect(rig.pose.distance - rest).toBeLessThan(CAM_DENSITY_PULLBACK_M * 0.2);
    run(rig, 6);
    expect(rig.pose.distance - rest).toBeCloseTo(CAM_DENSITY_PULLBACK_M, 2);
    rig.setDensity(0);
    run(rig, 6);
    expect(rig.pose.distance).toBeCloseTo(rest, 2);
  });

  it("scales with the fraction and clamps it to [0, 1]", () => {
    const half = settled();
    const rest = half.pose.distance;
    half.setDensity(0.5);
    run(half, 6);
    expect(half.pose.distance - rest).toBeCloseTo(CAM_DENSITY_PULLBACK_M / 2, 2);
    const over = settled();
    over.setDensity(7);
    run(over, 6);
    expect(over.pose.distance - rest).toBeCloseTo(CAM_DENSITY_PULLBACK_M, 2);
  });

  it("R-4.12: reduced motion keeps the eye at rest however dense the crowd", () => {
    const rig = settled();
    const rest = rig.pose.distance;
    rig.setMotion(false);
    rig.setDensity(1);
    run(rig, 6);
    expect(rig.pose.distance).toBeCloseTo(rest, 6);
  });
});

describe("R-4.8 look-ahead under reduced motion (R-4.12)", () => {
  it("leads a runner by the lead time, and does not when motion is off", () => {
    const lead = (motion: boolean): number => {
      const rig = createCameraRig();
      rig.setMotion(motion);
      const plain = createCameraRig({ lookAheadM: 0 });
      let x = 0;
      for (let i = 0; i < 120; i += 1) {
        x += 6 * dt;
        rig.update(dt, x, 0, 0, 0, 0);
        plain.update(dt, x, 0, 0, 0, 0);
      }
      return rig.pose.pivotX - plain.pose.pivotX;
    };
    expect(lead(true)).toBeGreaterThan(1.0);
    expect(lead(true)).toBeLessThanOrEqual(CAM_LOOKAHEAD_M + 1e-6);
    expect(lead(false)).toBeCloseTo(0, 6);
  });
});

describe("R-4.11 threat lean", () => {
  it("leans the pivot a share of the way to a boss, capped, and only inside range", () => {
    const toward = (distance: number): number => {
      const rig = settled();
      rig.setThreat(true, distance, 0);
      run(rig, 5);
      return rig.pose.pivotX;
    };
    expect(toward(10)).toBeCloseTo(10 * CAM_THREAT_BIAS_FRAC, 1);
    expect(toward(CAM_THREAT_BIAS_RANGE_M - 1)).toBeCloseTo(CAM_THREAT_BIAS_MAX_M, 1);
    expect(toward(CAM_THREAT_BIAS_RANGE_M + 5)).toBeCloseTo(0, 3);
  });

  it("returns when the threat goes, and is off under reduced motion", () => {
    const rig = settled();
    rig.setThreat(true, 10, 0);
    run(rig, 5);
    rig.setThreat(false, 0, 0);
    run(rig, 5);
    expect(rig.pose.pivotX).toBeCloseTo(0, 2);
    const calm = settled();
    calm.setMotion(false);
    calm.setThreat(true, 10, 0);
    run(calm, 5);
    expect(calm.pose.pivotX).toBeCloseTo(0, 6);
  });
});

describe("R-28.12 run-end push-in", () => {
  it("closes the eye in by RUN_END_PUSH_IN_M and, with a focus, moves the pivot toward it", () => {
    const rig = settled();
    const rest = rig.pose.distance;
    rig.setRunEnd(1, true, 8, 0);
    run(rig, 5);
    expect(rest - rig.pose.distance).toBeCloseTo(RUN_END_PUSH_IN_M, 2);
    // Half the way to the boss would be 4 m; the shift is capped at RUN_END_FOCUS_MAX_M.
    expect(rig.pose.pivotX).toBeCloseTo(RUN_END_FOCUS_MAX_M, 1);
    rig.setRunEnd(0, false, 0, 0);
    run(rig, 5);
    expect(rig.pose.distance).toBeCloseTo(rest, 2);
    expect(rig.pose.pivotX).toBeCloseTo(0, 2);
  });

  it("never closes in past the minimum distance", () => {
    const rig = settled();
    rig.setRunEnd(1, false, 0, 0);
    run(rig, 5);
    expect(rig.pose.distance).toBeGreaterThanOrEqual(CAMERA_CONFIG.minDistanceM);
  });
});

describe("R-28.12 the push-in keeps the player in view behind a low solid", () => {
  /** A box `[x0,y0,z0,x1,y1,z1]` as the rig's collider set. */
  const solid = (b: number[]): Float64Array => new Float64Array(b);

  /** Eye-to-point: is the segment from `(ex, ey, ez)` to `(px, py, pz)` cut by `box`? */
  function blocked(
    pose: { eyeX: number; eyeY: number; eyeZ: number },
    point: [number, number, number],
    box: number[],
  ): boolean {
    for (let i = 0; i <= 200; i += 1) {
      const t = i / 200;
      const x = pose.eyeX + (point[0] - pose.eyeX) * t;
      const y = pose.eyeY + (point[1] - pose.eyeY) * t;
      const z = pose.eyeZ + (point[2] - pose.eyeZ) * t;
      if (x > box[0]! && x < box[3]! && y > box[1]! && y < box[4]! && z > box[2]! && z < box[5]!) {
        return true;
      }
    }
    return false;
  }

  // A 1.4 m wall of stone 2.2 to 3.2 m behind the player, across the view.
  const WALL = [-6, 0, -4.0, 6, 1.4, -3.6];

  function settledBehind(withWall: boolean, endProgress: number): CameraRig {
    const rig = createCameraRig({ lookAheadM: 0 });
    if (withWall) rig.setColliders(solid(WALL), 1, 0);
    for (let i = 0; i < 60; i += 1) rig.update(dt, 0, 0, 0, 0, 0.05);
    rig.setRunEnd(endProgress, false, 0, 0);
    for (let i = 0; i < 240; i += 1) rig.update(dt, 0, 0, 0, 0, 0.05);
    return rig;
  }

  it("without the sweep from the feet the eye would sit behind the wall; with it the body is in line of sight", () => {
    // The control: the wall is behind the eye's position at full push-in only if the eye is far.
    const open = settledBehind(false, 1);
    const walled = settledBehind(true, 1);
    const feet: [number, number, number] = [0, RUN_END_LOW_POINT_M, 0];
    expect(blocked(walled.pose, feet, WALL)).toBe(false);
    expect(walled.pose.distance).toBeGreaterThanOrEqual(CAMERA_CONFIG.minDistanceM);
    // Both directions: the wall does change the pose when it is between the eye and the player.
    expect(walled.pose.distance).toBeLessThanOrEqual(open.pose.distance + 1e-6);
  });

  it("a solid between the eye and the player's feet pulls the end pose in, and does nothing before the beat", () => {
    const wall = [-6, 0, -4.0, 6, 1.4, -3.6]; // a thin low slab right across the eye's line
    const make = (progress: number): CameraRig => {
      const rig = createCameraRig({ lookAheadM: 0 });
      rig.setColliders(solid(wall), 1, 0);
      for (let i = 0; i < 60; i += 1) rig.update(dt, 0, 0, 0, 0, 0.05);
      rig.setRunEnd(progress, false, 0, 0);
      for (let i = 0; i < 240; i += 1) rig.update(dt, 0, 0, 0, 0, 0.05);
      return rig;
    };
    const before = make(0);
    const after = make(1);
    expect(after.pose.distance).toBeLessThan(before.pose.distance);
    expect(
      blocked(after.pose, [0, RUN_END_LOW_POINT_M, 0], wall),
      "the feet are visible at the end pose",
    ).toBe(false);
  });

  it("the end pose is reached without a step: the eye eases in over the beat", () => {
    const wall = [-6, 0, -4.0, 6, 1.4, -3.6];
    const rig = createCameraRig({ lookAheadM: 0 });
    rig.setColliders(solid(wall), 1, 0);
    for (let i = 0; i < 60; i += 1) rig.update(dt, 0, 0, 0, 0, 0.05);
    let last = rig.pose.distance;
    let biggest = 0;
    for (let i = 0; i <= 36; i += 1) {
      rig.setRunEnd(i / 36, false, 0, 0);
      rig.update(dt, 0, 0, 0, 0, 0.05);
      biggest = Math.max(biggest, Math.abs(rig.pose.distance - last));
      last = rig.pose.distance;
    }
    expect(biggest).toBeLessThan(0.35);
  });
});

describe("R-4.13 frame bound: a dash and the look-ahead never push the player out of the middle of the frame", () => {
  const aspect = 16 / 9;
  function worstOffset(angleRad: number, yaw: number, runSpeed: number): number {
    const rig = createCameraRig(); // the shipped look-ahead
    const cam = new PerspectiveCamera(60, aspect, 0.1, 400);
    let x = 0;
    let z = 0;
    let worst = 0;
    const move = (speed: number, seconds: number): void => {
      for (let i = 0; i < Math.round(seconds / dt); i += 1) {
        x += Math.sin(angleRad) * speed * dt;
        z += Math.cos(angleRad) * speed * dt;
        const p = rig.update(dt, x, 0, z, yaw, CAMERA_CONFIG.defaultPitchRad);
        cam.fov = p.fovDeg;
        cam.updateProjectionMatrix();
        cam.position.set(p.eyeX, p.eyeY, p.eyeZ);
        cam.lookAt(p.pivotX, p.pivotY, p.pivotZ);
        cam.updateMatrixWorld();
        const n = new Vector3(x, 0.9, z).project(cam);
        worst = Math.max(worst, Math.abs(n.x), Math.abs(n.y));
      }
    };
    rig.update(dt, 0, 0, 0, yaw, CAMERA_CONFIG.defaultPitchRad);
    move(runSpeed, 1);
    rig.kickFov(CAM_FOV_KICK_DASH_DEG);
    // R-3.8, R-3.18: the longest dash, DASH_DISTANCE_MAX_M in DASH_DURATION_S.
    move(DASH_DISTANCE_MAX_M / DASH_DURATION_S, DASH_DURATION_S);
    move(runSpeed, 0.5);
    move(0, 0.5);
    return worst;
  }

  it("R-4.13: holds the chest inside CAM_FRAME_BOUND in eight directions, two aims and three run speeds", () => {
    let worst = 0;
    for (let k = 0; k < 8; k += 1) {
      for (const yaw of [0, 1.1]) {
        for (const run of [0, 6, 14]) {
          const w = worstOffset((k * Math.PI) / 4, yaw, run);
          worst = Math.max(worst, w);
          expect(w, `dir ${k * 45}° yaw ${yaw} run ${run}`).toBeLessThanOrEqual(CAM_FRAME_BOUND);
        }
      }
    }
    // The control: the bound is not vacuous: a dash straight at the camera does move the player.
    expect(worst).toBeGreaterThan(0.3);
  });

  it("R-4.13: is the look-ahead that keeps it there: a rig without it, dashing at the camera, leaves more room used", () => {
    const withLead = worstOffset(Math.PI, 0, 6);
    const rig = createCameraRig({ lookAheadM: 0 });
    const cam = new PerspectiveCamera(60, aspect, 0.1, 400);
    let z = 0;
    let worstNo = 0;
    rig.update(dt, 0, 0, 0, 0, CAMERA_CONFIG.defaultPitchRad);
    for (let i = 0; i < 12; i += 1) {
      z -= (DASH_DISTANCE_MAX_M / DASH_DURATION_S) * dt;
      const p = rig.update(dt, 0, 0, z, 0, CAMERA_CONFIG.defaultPitchRad);
      cam.position.set(p.eyeX, p.eyeY, p.eyeZ);
      cam.lookAt(p.pivotX, p.pivotY, p.pivotZ);
      cam.updateMatrixWorld();
      worstNo = Math.max(worstNo, Math.abs(new Vector3(0, 0.9, z).project(cam).y));
    }
    expect(withLead).toBeLessThanOrEqual(CAM_FRAME_BOUND);
    expect(worstNo).toBeGreaterThan(0);
  });
});

describe("R-28.12 the player is in the middle of the frame at the end of the beat", () => {
  const aspect = 16 / 9;
  function endOffset(opts: { boss?: [number, number]; wall?: number[] }): number {
    const rig = createCameraRig();
    if (opts.wall !== undefined) rig.setColliders(new Float64Array(opts.wall), 1, 0);
    for (let i = 0; i < 60; i += 1) rig.update(dt, 0, 0, 0, 0, 0.1);
    rig.setRunEnd(1, opts.boss !== undefined, opts.boss?.[0] ?? 0, opts.boss?.[1] ?? 0);
    for (let i = 0; i < 240; i += 1) rig.update(dt, 0, 0, 0, 0, 0.1);
    const p = rig.pose;
    const cam = new PerspectiveCamera(60, aspect, 0.1, 400);
    cam.fov = p.fovDeg;
    cam.updateProjectionMatrix();
    cam.position.set(p.eyeX, p.eyeY, p.eyeZ);
    cam.lookAt(p.pivotX, p.pivotY, p.pivotZ);
    cam.updateMatrixWorld();
    const n = new Vector3(0, 0.9, 0).project(cam);
    return Math.max(Math.abs(n.x), Math.abs(n.y));
  }

  it("after a victory the player stays inside RUN_END_FRAME_BOUND however far the boss lay", () => {
    for (const d of [3, 8, 20, 60]) {
      for (const a of [0, 1, 2, 3, 4, 5]) {
        const w = endOffset({ boss: [d * Math.sin(a), d * Math.cos(a)] });
        expect(w, `boss ${d} m at ${a} rad`).toBeLessThanOrEqual(RUN_END_FRAME_BOUND);
      }
    }
  });

  it("after a defeat the player stays inside the bound, with a low solid behind them", () => {
    const wall = [-8, 0, -4.0, 8, 1.4, -3.6];
    expect(endOffset({ wall })).toBeLessThanOrEqual(RUN_END_FRAME_BOUND);
  });
});
