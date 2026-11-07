import { describe, expect, it } from "vitest";
import { DEFAULT_CAMERA_PITCH_RAD } from "@/core/contracts";
import {
  CAMERA_CONFIG,
  clampPitch,
  createCameraRig,
  shortestAngleDelta,
  springFactor,
} from "@/render/scene";

/** R-4.1 follow rig, R-4.2 pitch clamp, R-4.7 (the rig has no path back into sim), 09 §5. */
describe("springFactor — R-4.1 exponential smoothing", () => {
  it("is 1 − exp(−dt/tau)", () => {
    expect(springFactor(CAMERA_CONFIG.posSmoothS, CAMERA_CONFIG.posSmoothS)).toBeCloseTo(
      1 - Math.exp(-1),
      10,
    );
    expect(springFactor(0.05, 0.1)).toBeCloseTo(1 - Math.exp(-0.5), 10);
  });

  it("does not move for a zero, negative or non-finite dt", () => {
    expect(springFactor(0, 0.1)).toBe(0);
    expect(springFactor(-1, 0.1)).toBe(0);
    expect(springFactor(Number.NaN, 0.1)).toBe(0);
    expect(springFactor(Number.POSITIVE_INFINITY, 0.1)).toBe(0);
  });

  it("approaches 1 for a long frame without overshooting", () => {
    const k = springFactor(10, 0.1);
    expect(k).toBeGreaterThan(0.999);
    expect(k).toBeLessThanOrEqual(1);
  });
});

describe("clampPitch — R-4.2", () => {
  it("clamps to the rulebook range and passes values inside it through", () => {
    expect(clampPitch(2)).toBe(CAMERA_CONFIG.pitchMaxRad);
    expect(clampPitch(-2)).toBe(CAMERA_CONFIG.pitchMinRad);
    expect(clampPitch(0.3)).toBe(0.3);
    expect(CAMERA_CONFIG.pitchMinRad).toBeCloseTo(-0.6109, 4);
    expect(CAMERA_CONFIG.pitchMaxRad).toBeCloseTo(1.1345, 4);
  });

  it("treats a non-finite pitch as level", () => {
    expect(clampPitch(Number.NaN)).toBe(0);
  });
});

describe("shortestAngleDelta", () => {
  it("takes the short way round ±π", () => {
    expect(shortestAngleDelta(3.0, -3.0)).toBeCloseTo(2 * Math.PI - 6.0, 6);
    expect(shortestAngleDelta(-3.0, 3.0)).toBeCloseTo(-(2 * Math.PI - 6.0), 6);
    expect(shortestAngleDelta(0, 1)).toBe(1);
  });
});

describe("createCameraRig — R-4.1 follow rig", () => {
  it("snaps to the player on the first update, with the pivot CAM_HEIGHT_M above the origin", () => {
    const rig = createCameraRig();
    const pose = rig.update(0.016, 10, 0, -5, 0, 0);
    expect(pose.pivotX).toBe(10);
    expect(pose.pivotY).toBe(CAMERA_CONFIG.heightM);
    expect(pose.pivotZ).toBe(-5);
  });

  it("places the eye CAM_DISTANCE_M from the pivot at every legal pitch and yaw", () => {
    const rig = createCameraRig();
    for (const pitch of [CAMERA_CONFIG.pitchMinRad, 0, 0.5, CAMERA_CONFIG.pitchMaxRad]) {
      for (const yaw of [0, 1, -2.5, 4]) {
        rig.reset();
        const p = rig.update(0.016, 3, 0, 4, yaw, pitch);
        const d = Math.hypot(p.eyeX - p.pivotX, p.eyeY - p.pivotY, p.eyeZ - p.pivotZ);
        expect(d).toBeCloseTo(CAMERA_CONFIG.distanceM, 5);
      }
    }
  });

  it("puts the eye behind the aim direction (sin yaw, 0, cos yaw), raised by the pitch", () => {
    const rig = createCameraRig();
    const level = rig.update(0.016, 0, 0, 0, 0, 0);
    expect(level.eyeX).toBeCloseTo(0, 6);
    expect(level.eyeZ).toBeCloseTo(-CAMERA_CONFIG.distanceM, 6);
    expect(level.eyeY).toBeCloseTo(CAMERA_CONFIG.heightM, 6);

    rig.reset();
    const quarter = rig.update(0.016, 0, 0, 0, Math.PI / 2, 0);
    expect(quarter.eyeX).toBeCloseTo(-CAMERA_CONFIG.distanceM, 6);
    expect(quarter.eyeZ).toBeCloseTo(0, 6);

    rig.reset();
    const raised = rig.update(0.016, 0, 0, 0, 0, Math.PI / 6);
    expect(raised.eyeY).toBeCloseTo(CAMERA_CONFIG.heightM + CAMERA_CONFIG.distanceM * 0.5, 6);
  });

  it("clamps the pitch it uses to R-4.2, whatever aim it is given", () => {
    const rig = createCameraRig();
    expect(rig.update(0.016, 0, 0, 0, 0, 5).pitch).toBe(CAMERA_CONFIG.pitchMaxRad);
    rig.reset();
    expect(rig.update(0.016, 0, 0, 0, 0, -5).pitch).toBe(CAMERA_CONFIG.pitchMinRad);
  });

  it("follows a moving player by the spring factor each frame", () => {
    const rig = createCameraRig();
    rig.update(0.016, 0, 0, 0, 0, 0);
    const dt = 0.05;
    const pose = rig.update(dt, 10, 0, 0, 0, 0);
    const k = 1 - Math.exp(-dt / CAMERA_CONFIG.posSmoothS);
    expect(pose.pivotX).toBeCloseTo(10 * k, 6);
    expect(pose.pivotX).toBeGreaterThan(0);
    expect(pose.pivotX).toBeLessThan(10);
  });

  it("follows the aim with the rotation spring: yaw and pitch each move by 1 − exp(−dt/CAM_ROT_SMOOTH_S)", () => {
    const rig = createCameraRig();
    rig.update(0.016, 0, 0, 0, 0, 0);
    const dt = CAMERA_CONFIG.rotSmoothS;
    const pose = rig.update(dt, 0, 0, 0, 1, 0.5);
    const k = 1 - Math.exp(-1);
    expect(pose.yaw).toBeCloseTo(k, 6);
    expect(pose.pitch).toBeCloseTo(0.5 * k, 6);
  });

  it("keeps the smoothed pitch inside R-4.2 on every later frame, not only the first", () => {
    const rig = createCameraRig();
    rig.update(0.016, 0, 0, 0, 0, 0);
    for (let i = 0; i < 300; i += 1) {
      const pose = rig.update(0.016, 0, 0, 0, 0, 9);
      expect(pose.pitch).toBeLessThanOrEqual(CAMERA_CONFIG.pitchMaxRad);
    }
    expect(rig.pose.pitch).toBeCloseTo(CAMERA_CONFIG.pitchMaxRad, 4);
  });

  it("converges on a stationary player and holds there", () => {
    const rig = createCameraRig();
    rig.update(0.016, 0, 0, 0, 0, 0);
    let pose = rig.update(0.016, 8, 0, 8, 0, 0);
    for (let i = 0; i < 200; i += 1) pose = rig.update(0.016, 8, 0, 8, 0, 0);
    expect(pose.pivotX).toBeCloseTo(8, 4);
    expect(pose.pivotZ).toBeCloseTo(8, 4);
  });

  it("turns yaw by the short arc through ±π instead of spinning", () => {
    const rig = createCameraRig();
    rig.update(0.016, 0, 0, 0, 3.0, 0);
    const pose = rig.update(0.016, 0, 0, 0, -3.0, 0);
    // The short way from 3.0 to −3.0 passes through π, so yaw only increases a little.
    expect(pose.yaw).toBeGreaterThan(3.0);
    expect(pose.yaw).toBeLessThan(3.0 + (2 * Math.PI - 6.0));
  });

  it("holds still for a zero dt and treats non-finite aim as zero rather than propagating NaN", () => {
    const rig = createCameraRig();
    rig.update(0.016, 0, 0, 0, 1, 0.2);
    const held = { ...rig.update(0, 5, 0, 5, 1, 0.2) };
    expect(held.pivotX).toBe(0);
    const bad = rig.update(0.016, 0, 0, 0, Number.NaN, Number.NaN);
    for (const v of Object.values(bad)) expect(Number.isFinite(v)).toBe(true);
  });

  it("starts at the presentation default pitch before any aim is supplied", () => {
    expect(createCameraRig().pose.pitch).toBe(CAMERA_CONFIG.defaultPitchRad);
  });

  it("takes its default pitch from the contract the input service also starts from (09 §5.3)", () => {
    expect(CAMERA_CONFIG.defaultPitchRad).toBe(DEFAULT_CAMERA_PITCH_RAD);
  });
});
