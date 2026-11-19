/**
 * R-4.6 boss framing: the two-shot holds for `BOSS_INTRO` (R-12.9) and only then; the intro's
 * length is the sim's (`BOSS_INTRO_S`, halved under `reduceMotion`) and framing is skipped
 * under `reduceMotion`.
 */
import { describe, expect, it } from "vitest";
import { BOSS_INTRO_S } from "@/content/bosses";
import { TICKS_PER_SECOND, secondsToTicks } from "@/core";
import { CAMERA_CONFIG, createCameraRig } from "@/render/scene";
import { bossFramingActive, findEntityPosition } from "@/render/world";
import { allocHandle } from "@/core/ecs";

const BOSS = { x: 12, z: 0 };

/** Run the rig through an intro of `total` ticks followed by `after` ticks of play; return samples. */
function runIntro(total: number, after: number, reduceMotion: boolean) {
  const rig = createCameraRig();
  const dt = 1 / TICKS_PER_SECOND;
  const samples: { active: boolean; distance: number; pivotX: number; pitch: number }[] = [];
  for (let tick = 0; tick < total + after; tick += 1) {
    const intro = tick < total ? { ticksLeft: total - tick, ticksTotal: total } : undefined;
    const active = bossFramingActive(intro, reduceMotion);
    rig.setBossFocus(active, BOSS.x, BOSS.z);
    const pose = rig.update(dt, 0, 0, 0, 0, CAMERA_CONFIG.defaultPitchRad);
    samples.push({ active, distance: pose.distance, pivotX: pose.pivotX, pitch: pose.pitch });
  }
  return samples;
}

describe("bossFramingActive — R-4.6, R-12.9", () => {
  it("is on for exactly the intro's ticks, full length and halved", () => {
    const full = secondsToTicks(BOSS_INTRO_S);
    for (const total of [full, Math.floor(full / 2)]) {
      const samples = runIntro(total, 30, false);
      expect(samples.filter((s) => s.active)).toHaveLength(total);
      expect(samples.slice(0, total).every((s) => s.active)).toBe(true);
      expect(samples.slice(total).some((s) => s.active)).toBe(false);
    }
    expect(Math.floor(full / 2)).toBeLessThan(full);
  });

  it("is off with no intro, and off under reduceMotion for the whole intro (R-4.6)", () => {
    expect(bossFramingActive(undefined, false)).toBe(false);
    expect(bossFramingActive({ ticksLeft: 0, ticksTotal: 180 }, false)).toBe(false);
    expect(bossFramingActive({ ticksLeft: 90, ticksTotal: 180 }, true)).toBe(false);
    expect(bossFramingActive({ ticksLeft: 90, ticksTotal: 180 }, false)).toBe(true);
  });
});

describe("camera rig boss framing — R-4.6", () => {
  it("frames the two-shot during BOSS_INTRO: midpoint pivot, widened distance, biased pitch", () => {
    const total = secondsToTicks(BOSS_INTRO_S);
    const samples = runIntro(total, 4 * TICKS_PER_SECOND, false);
    const lerpTicks = Math.round(CAMERA_CONFIG.bossFrameS * TICKS_PER_SECOND);
    // Start: ordinary follow.
    expect(samples[0]!.distance).toBeCloseTo(CAMERA_CONFIG.distanceM, 1);
    expect(samples[0]!.pivotX).toBeCloseTo(0, 1);
    // After the lerp and the springs settle, held until the intro ends.
    const held = samples[total - 1]!;
    expect(held.distance).toBeCloseTo(CAMERA_CONFIG.bossFrameDistanceM, 1);
    expect(held.pivotX).toBeCloseTo(BOSS.x / 2, 1);
    expect(held.pitch).toBeCloseTo(CAMERA_CONFIG.bossFramePitchRad, 2);
    // Mid-lerp is strictly between the two.
    const mid = samples[Math.floor(lerpTicks / 2)]!;
    expect(mid.distance).toBeGreaterThan(CAMERA_CONFIG.distanceM);
    expect(mid.distance).toBeLessThan(held.distance);
    // The framing lasts the intro and then lets go.
    const end = samples[samples.length - 1]!;
    expect(end.distance).toBeCloseTo(CAMERA_CONFIG.distanceM, 1);
    expect(end.pivotX).toBeCloseTo(0, 1);
  });

  it("yaws toward the boss so both are in shot", () => {
    const rig = createCameraRig();
    rig.setBossFocus(true, BOSS.x, BOSS.z);
    for (let i = 0; i < 4 * TICKS_PER_SECOND; i += 1) rig.update(1 / 60, 0, 0, 0, 0, 0.3);
    // Boss on +X: forward (sin yaw, cos yaw) points at +X, the eye sits on -X of the pivot.
    expect(rig.pose.yaw).toBeCloseTo(Math.PI / 2, 2);
    expect(rig.pose.eyeX).toBeLessThan(rig.pose.pivotX);
  });

  it("does not move the camera for the intro under reduceMotion", () => {
    const total = Math.floor(secondsToTicks(BOSS_INTRO_S) / 2);
    const samples = runIntro(total, 0, true);
    for (const s of samples) {
      expect(s.distance).toBeCloseTo(CAMERA_CONFIG.distanceM, 6);
      expect(s.pivotX).toBeCloseTo(0, 6);
    }
  });
});

describe("findEntityPosition", () => {
  it("finds a packed handle's row, and reports a miss", () => {
    const entities = new Float32Array([3, 1, 0, 2, 0, 0, 0, 8, 4, 0, -6, 0, 0, 0]);
    const entityHandles = new Float64Array([allocHandle(3, 0), allocHandle(8, 2)]);
    const out = { x: 0, z: 0 };
    expect(findEntityPosition({ entities, entityHandles }, allocHandle(8, 2), out)).toBe(true);
    expect(out).toEqual({ x: 4, z: -6 });
    expect(findEntityPosition({ entities, entityHandles }, allocHandle(8, 3), out)).toBe(false);
  });
});

it("look-ahead fades out of the two-shot pivot while framing is in (R-4.6)", () => {
  const dt = 1 / 60;
  const framing = createCameraRig({ lookAheadM: 2 });
  const plain = createCameraRig({ lookAheadM: 0 });
  let x = 0;
  const step = (speed: number, frames: number): void => {
    for (let i = 0; i < frames; i += 1) {
      x += speed * dt;
      framing.update(dt, x, 0, 0, 0, 0);
      plain.update(dt, x, 0, 0, 0, 0);
    }
  };
  step(7, 60);
  expect(framing.pose.pivotX - plain.pose.pivotX).toBeGreaterThan(0.5);

  framing.setBossFocus(true, 0, 10);
  plain.setBossFocus(true, 0, 10);
  step(7, 60 + Math.ceil(CAMERA_CONFIG.bossFrameS * 60));
  // Framing owns the pivot's target once the blend is full, so the two rigs agree exactly:
  // the midpoint law (`R-4.6`) carries no look-ahead term.
  expect(framing.pose.pivotX - plain.pose.pivotX).toBeLessThan(1e-4);
  expect(framing.pose.pivotZ - plain.pose.pivotZ).toBeLessThan(1e-4);
});
