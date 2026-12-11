import { describe, expect, it } from "vitest";
import { CAM_PITCH_MAX_RAD, CAM_PITCH_MIN_RAD, DEFAULT_CAMERA_PITCH_RAD } from "@/core/contracts";
import {
  CAMERA_CONFIG,
  CAM_LOOKAHEAD_LEAD_S,
  CAM_LOOKAHEAD_M,
  cameraThreatHandle,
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
    const rig = createCameraRig({ lookAheadM: 0 });
    const pose = rig.update(0.016, 10, 0, -5, 0, 0);
    expect(pose.pivotX).toBe(10);
    expect(pose.pivotY).toBe(CAMERA_CONFIG.heightM);
    expect(pose.pivotZ).toBe(-5);
  });

  it("places the eye CAM_DISTANCE_M from the pivot at every legal pitch and yaw", () => {
    const rig = createCameraRig({ lookAheadM: 0 });
    for (const pitch of [CAMERA_CONFIG.pitchMinRad, 0, 0.5, CAMERA_CONFIG.pitchMaxRad]) {
      for (const yaw of [0, 1, -2.5, 4]) {
        rig.reset();
        const p = rig.update(0.016, 3, 0, 4, yaw, pitch);
        const d = Math.hypot(p.eyeX - p.pivotX, p.eyeY - p.pivotY, p.eyeZ - p.pivotZ);
        expect(d).toBeCloseTo(CAMERA_CONFIG.distanceM, 5);
      }
    }
  });

  it("R-4.14: the distance setting scales the base distance, clamps to its choices' range, and 1 changes nothing", () => {
    const rig = createCameraRig({ lookAheadM: 0 });
    const at = (scale: number): number => {
      rig.reset();
      rig.setDistanceScale(scale);
      const p = rig.update(0.016, 0, 0, 0, 0, 0.3);
      return Math.hypot(p.eyeX - p.pivotX, p.eyeY - p.pivotY, p.eyeZ - p.pivotZ);
    };
    expect(at(1)).toBeCloseTo(CAMERA_CONFIG.distanceM, 5);
    expect(at(0.8)).toBeCloseTo(CAMERA_CONFIG.distanceM * 0.8, 5);
    expect(at(1.25)).toBeCloseTo(CAMERA_CONFIG.distanceM * 1.25, 5);
    expect(at(9)).toBeCloseTo(CAMERA_CONFIG.distanceM * 1.25, 5);
    expect(at(0)).toBeCloseTo(CAMERA_CONFIG.distanceM * 0.8, 5);
  });

  it("puts the eye behind the aim direction (sin yaw, 0, cos yaw), raised by the pitch", () => {
    const rig = createCameraRig({ lookAheadM: 0 });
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
    const rig = createCameraRig({ lookAheadM: 0 });
    expect(rig.update(0.016, 0, 0, 0, 0, 5).pitch).toBe(CAMERA_CONFIG.pitchMaxRad);
    rig.reset();
    expect(rig.update(0.016, 0, 0, 0, 0, -5).pitch).toBe(CAMERA_CONFIG.pitchMinRad);
  });

  it("follows a moving player by the spring factor each frame", () => {
    const rig = createCameraRig({ lookAheadM: 0 });
    rig.update(0.016, 0, 0, 0, 0, 0);
    const dt = 0.05;
    const pose = rig.update(dt, 10, 0, 0, 0, 0);
    const k = 1 - Math.exp(-dt / CAMERA_CONFIG.posSmoothS);
    expect(pose.pivotX).toBeCloseTo(10 * k, 6);
    expect(pose.pivotX).toBeGreaterThan(0);
    expect(pose.pivotX).toBeLessThan(10);
  });

  it("follows the aim with the rotation spring: yaw and pitch each move by 1 − exp(−dt/CAM_ROT_SMOOTH_S)", () => {
    const rig = createCameraRig({ lookAheadM: 0 });
    rig.update(0.016, 0, 0, 0, 0, 0);
    const dt = CAMERA_CONFIG.rotSmoothS;
    const pose = rig.update(dt, 0, 0, 0, 1, 0.5);
    const k = 1 - Math.exp(-1);
    expect(pose.yaw).toBeCloseTo(k, 6);
    expect(pose.pitch).toBeCloseTo(0.5 * k, 6);
  });

  it("keeps the smoothed pitch inside R-4.2 on every later frame, not only the first", () => {
    const rig = createCameraRig({ lookAheadM: 0 });
    rig.update(0.016, 0, 0, 0, 0, 0);
    for (let i = 0; i < 300; i += 1) {
      const pose = rig.update(0.016, 0, 0, 0, 0, 9);
      expect(pose.pitch).toBeLessThanOrEqual(CAMERA_CONFIG.pitchMaxRad);
    }
    expect(rig.pose.pitch).toBeCloseTo(CAMERA_CONFIG.pitchMaxRad, 4);
  });

  it("converges on a stationary player and holds there", () => {
    const rig = createCameraRig({ lookAheadM: 0 });
    rig.update(0.016, 0, 0, 0, 0, 0);
    let pose = rig.update(0.016, 8, 0, 8, 0, 0);
    for (let i = 0; i < 200; i += 1) pose = rig.update(0.016, 8, 0, 8, 0, 0);
    expect(pose.pivotX).toBeCloseTo(8, 4);
    expect(pose.pivotZ).toBeCloseTo(8, 4);
  });

  it("turns yaw by the short arc through ±π instead of spinning", () => {
    const rig = createCameraRig({ lookAheadM: 0 });
    rig.update(0.016, 0, 0, 0, 3.0, 0);
    const pose = rig.update(0.016, 0, 0, 0, -3.0, 0);
    // The short way from 3.0 to −3.0 passes through π, so yaw only increases a little.
    expect(pose.yaw).toBeGreaterThan(3.0);
    expect(pose.yaw).toBeLessThan(3.0 + (2 * Math.PI - 6.0));
  });

  it("holds still for a zero dt and treats non-finite aim as zero rather than propagating NaN", () => {
    const rig = createCameraRig({ lookAheadM: 0 });
    rig.update(0.016, 0, 0, 0, 1, 0.2);
    const held = { ...rig.update(0, 5, 0, 5, 1, 0.2) };
    expect(held.pivotX).toBe(0);
    const bad = rig.update(0.016, 0, 0, 0, Number.NaN, Number.NaN);
    for (const v of Object.values(bad)) expect(Number.isFinite(v)).toBe(true);
  });

  it("starts at the presentation default pitch before any aim is supplied", () => {
    expect(createCameraRig({ lookAheadM: 0 }).pose.pitch).toBe(CAMERA_CONFIG.defaultPitchRad);
  });

  it("takes its default pitch from the contract the input service also starts from (09 §5.3)", () => {
    expect(CAMERA_CONFIG.defaultPitchRad).toBe(DEFAULT_CAMERA_PITCH_RAD);
  });

  it("takes its pitch clamp from the contract both consumers bind to (R-4.2)", () => {
    expect(CAMERA_CONFIG.pitchMinRad).toBe(CAM_PITCH_MIN_RAD);
    expect(CAMERA_CONFIG.pitchMaxRad).toBe(CAM_PITCH_MAX_RAD);
  });
});

/** `PRES_LOOKAHEAD_M` (`09` §5.2): an eased lead offset along movement, landed off. */
describe("createCameraRig — look-ahead lead", () => {
  const dt = 1 / 60;

  /** Run both rigs over `frames` frames of movement at `speed` m/s along +x. */
  function runTogether(
    a: ReturnType<typeof createCameraRig>,
    b: ReturnType<typeof createCameraRig>,
    frames: number,
    speed: number,
    x0: number,
  ): number {
    let x = x0;
    for (let i = 0; i < frames; i += 1) {
      x += speed * dt;
      a.update(dt, x, 0, 0, 0, 0);
      b.update(dt, x, 0, 0, 0, 0);
    }
    return x;
  }

  it("R-4.8: ships on at the rulebook reach, and a rig of reach 0 never leads the player", () => {
    expect(CAMERA_CONFIG.lookAheadM).toBe(CAM_LOOKAHEAD_M);
    expect(CAMERA_CONFIG.lookAheadLeadS).toBe(CAM_LOOKAHEAD_LEAD_S);
    const rig = createCameraRig({ lookAheadM: 0 });
    let x = 0;
    rig.update(dt, 0, 0, 0, 0, 0);
    for (let i = 0; i < 120; i += 1) {
      x += 7 * dt;
      const pose = rig.update(dt, x, 0, 0, 0, 0);
      expect(pose.pivotX).toBeLessThanOrEqual(x);
    }
  });

  it("R-4.8: leads by the movement velocity times the lead time, and by no more than the reach", () => {
    const plain = createCameraRig({ lookAheadM: 0 });
    const rig = createCameraRig({ lookAheadM: 2 });
    runTogether(rig, plain, 120, 7, 0);
    expect(rig.pose.pivotX - plain.pose.pivotX).toBeCloseTo(7 * CAMERA_CONFIG.lookAheadLeadS, 3);

    const plainFast = createCameraRig({ lookAheadM: 0 });
    const fast = createCameraRig({ lookAheadM: 2 });
    const xf = runTogether(fast, plainFast, 120, 40, 0);
    expect(fast.pose.pivotX - plainFast.pose.pivotX).toBeCloseTo(2, 2);
    expect(xf).toBeGreaterThan(0);
  });

  it("eases through a direction flip instead of whipping to the new goal", () => {
    const plain = createCameraRig({ lookAheadM: 0 });
    const rig = createCameraRig({ lookAheadM: 2 });
    const x = runTogether(rig, plain, 120, 7, 0);
    const before = rig.pose.pivotX - plain.pose.pivotX;
    expect(before).toBeGreaterThan(0.5);
    runTogether(rig, plain, 1, -7, x);
    const afterOne = rig.pose.pivotX - plain.pose.pivotX;
    // The goal flipped to −0.7 m; an un-eased `velocity × k` offset would be there in one
    // frame. Eased, the offset is still positive the frame after the flip.
    expect(afterOne).toBeGreaterThan(0.3);
    runTogether(rig, plain, 120, -7, x - 7 * dt);
    expect(rig.pose.pivotX - plain.pose.pivotX).toBeCloseTo(-7 * CAMERA_CONFIG.lookAheadLeadS, 3);
  });

  it("seeds zero offset on the first update after a reset", () => {
    const rig = createCameraRig({ lookAheadM: 2 });
    const x = runTogether(rig, createCameraRig({ lookAheadM: 0 }), 60, 7, 0);
    rig.reset();
    const pose = rig.update(dt, x + 1, 0, 0, 0, 0);
    expect(pose.pivotX).toBe(x + 1);
  });

  it("seeds zero offset for a zero or rewound frame delta, not only after a reset (`09` §5.2)", () => {
    const plain = createCameraRig({ lookAheadM: 0 });
    const rig = createCameraRig({ lookAheadM: 2 });
    const x = runTogether(rig, plain, 60, 7, 0);
    const leadBefore = rig.pose.pivotX - plain.pose.pivotX;
    expect(leadBefore).toBeGreaterThan(0.3);

    // A stalled or rewound frame carries no velocity: the offset re-seeds at zero and
    // the pivot's spring holds, so the pose stays finite and unmoved even as the player
    // teleports across the frame gap.
    let heldX = x;
    for (const stalled of [0, -dt]) {
      const before = rig.pose.pivotX;
      heldX += 3;
      const pose = rig.update(stalled, heldX, 0, 0, 0, 0);
      for (const v of Object.values(pose)) expect(Number.isFinite(v)).toBe(true);
      expect(pose.pivotX).toBe(before);
      plain.update(stalled, heldX, 0, 0, 0, 0);
    }

    // The next live frame has a standing player and a last position re-seeded on the
    // stalled frames, so both rigs chase the same point: the lead decays by exactly the
    // follow spring and never spikes from a stale last position.
    const pose = rig.update(dt, heldX, 0, 0, 0, 0);
    plain.update(dt, heldX, 0, 0, 0, 0);
    const follow = springFactor(dt, CAMERA_CONFIG.posSmoothS);
    expect(pose.pivotX - plain.pose.pivotX).toBeCloseTo(leadBefore * (1 - follow), 6);
  });
});

describe("reset — the view never snaps its angle (feedback 1.2)", () => {
  it("keeps the lagging yaw and pitch and snaps only the pivot", () => {
    const rig = createCameraRig();
    rig.update(1 / 60, 0, 0, 0, 0, DEFAULT_CAMERA_PITCH_RAD);
    // A fast turn: one short frame leaves the spring well behind the aim.
    rig.update(1 / 60, 0, 0, 0, 1.2, DEFAULT_CAMERA_PITCH_RAD);
    const lagging = rig.pose.yaw;
    expect(lagging).toBeLessThan(1.2);
    rig.resetPivot();
    rig.update(1 / 60, 5, 0, 5, 1.2, DEFAULT_CAMERA_PITCH_RAD);
    // The pivot jumped to the player…
    expect(rig.pose.pivotX).toBeCloseTo(5, 3);
    // …the angle did not jump to the aim; it only took one ordinary spring step.
    expect(rig.pose.yaw).toBeCloseTo(lagging, 10);
    rig.update(1 / 60, 5, 0, 5, 1.2, DEFAULT_CAMERA_PITCH_RAD);
    expect(rig.pose.yaw).toBeGreaterThan(lagging);
  });

  it("still places a fresh rig at its first aim", () => {
    const rig = createCameraRig();
    rig.resetPivot();
    rig.update(1 / 60, 0, 0, 0, 0.8, DEFAULT_CAMERA_PITCH_RAD);
    expect(rig.pose.yaw).toBeCloseTo(0.8, 10);
  });
});

describe("auto-target never steers the camera (feedback 1.2, 6)", () => {
  it("only a boss is a threat; the ability lock-on is not a camera input", () => {
    expect(cameraThreatHandle([])).toBeNull();
    expect(cameraThreatHandle([{ handle: 7 }, { handle: 9 }])).toBe(7);
  });

  it("keeps the yaw on the mouse aim while a boss is leaned toward off-axis", () => {
    const rig = createCameraRig({ lookAheadM: 0 });
    rig.setThreat(true, 20, 0);
    for (let i = 0; i < 120; i += 1) rig.update(1 / 60, 0, 0, 0, 0.4, DEFAULT_CAMERA_PITCH_RAD);
    expect(rig.pose.yaw).toBeCloseTo(0.4, 6);
  });
});
