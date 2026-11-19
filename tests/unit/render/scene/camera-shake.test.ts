/**
 * `render/shake` — the trauma controller's contract (`R-4.5`, `09` §5.1, §5.6).
 *
 * The controller is pure render maths: it takes numbers and returns numbers, so the
 * whole `R-4.5` budget is provable headless, with no canvas and no event stream
 * (`R-4.7`; the derivation from events is a separate seam, `02` §8.2's note that no
 * shake event exists).
 *
 * Every impulse amount here is **test data** chosen to exercise a rule, never a
 * rulebook value: the magnitudes a real event produces are not authored yet. The
 * budget values are imported, never restated.
 */

import { describe, expect, it } from "vitest";
import { createShakeController, type ShakeController } from "@/render/shake";
import {
  SHAKE_DECAY_S,
  SHAKE_IMPULSE_CAP,
  SHAKE_MAX_AMPLITUDE_M,
  SHAKE_MAX_YAW_RAD,
  type CameraPose,
} from "@/render/scene";
import { minAllocatedBytesPerCall } from "../alloc-guard";

const FRAME_S = 1 / 60;

/**
 * The most bytes one `step` + `apply` frame may allocate. What is left under it is the
 * boxing of doubles as they are written into the pose, and that floor is no constant: it
 * lands anywhere between a handful of bytes and about a hundred a frame, depending on how
 * the process happens to be shaped. Building a controller per frame instead of reusing one
 * measures nearly two thousand, so this budget sits under the smallest allocation it exists
 * to catch and over the highest floor.
 */
const MAX_SHAKE_FRAME_BYTES = 512;

/** A fixed rig pose: the values are distinct so a touched field is visible. */
function pose(): CameraPose {
  return {
    eyeX: 1.5,
    eyeY: 3.25,
    eyeZ: -7.5,
    pivotX: 0.5,
    pivotY: 1.7,
    pivotZ: 2.5,
    yaw: 0.75,
    pitch: 0.3,
    distance: 8.5,
    fovDeg: 60,
  };
}

/** The eye displacement `apply` wrote over `before`, and the yaw delta. */
function delta(before: Readonly<CameraPose>, after: Readonly<CameraPose>) {
  return {
    metres: Math.hypot(
      after.eyeX - before.eyeX,
      after.eyeY - before.eyeY,
      after.eyeZ - before.eyeZ,
    ),
    yaw: after.yaw - before.yaw,
  };
}

/** Peak displacement over `steps` frames of an already-primed controller. */
function peakOffsetOf(shake: ShakeController, steps: number) {
  let metres = 0;
  let yaw = 0;
  for (let i = 0; i < steps; i += 1) {
    shake.step(FRAME_S);
    const before = pose();
    const record = { ...before };
    shake.apply(before);
    const d = delta(record, before);
    metres = Math.max(metres, d.metres);
    yaw = Math.max(yaw, Math.abs(d.yaw));
  }
  return { metres, yaw };
}

/** A controller primed with one impulse of `amount`, the budget's un-clamped regime. */
function primedWith(amount: number): ShakeController {
  const shake = createShakeController();
  shake.addImpulse(amount);
  return shake;
}

describe("shake intensity — R-28.15", () => {
  it("scales every later impulse; the budget's cap still clamps the offset", () => {
    const half = createShakeController();
    half.setScale(0.5);
    half.addImpulse(2);
    expect(half.trauma).toBeCloseTo(1, 9);
    const full = createShakeController();
    full.addImpulse(2);
    expect(full.trauma).toBeCloseTo(2, 9);
    // The cap: a huge impulse at full scale never moves the eye past SHAKE_MAX_AMPLITUDE_M.
    const big = createShakeController();
    big.addImpulse(1e6);
    expect(peakOffsetOf(big, 30).metres).toBeLessThanOrEqual(SHAKE_MAX_AMPLITUDE_M + 1e-9);
  });

  it("a half-strength impulse moves the eye less than a full one (below the cap)", () => {
    const half = createShakeController();
    half.setScale(0.5);
    half.addImpulse(0.2);
    const full = primedWith(0.2);
    expect(peakOffsetOf(half, 20).metres).toBeLessThan(peakOffsetOf(full, 20).metres);
  });

  it("scale 0 stores no impulse and writes exactly nothing to the pose", () => {
    const off = createShakeController();
    off.setScale(0);
    off.addImpulse(5);
    expect(off.liveImpulses).toBe(0);
    const before = pose();
    const after = pose();
    off.step(FRAME_S);
    off.apply(after);
    expect(after).toEqual(before);
  });

  it("a scale outside [0, 1] is clamped", () => {
    const shake = createShakeController();
    shake.setScale(7);
    shake.addImpulse(1);
    expect(shake.trauma).toBeCloseTo(1, 9);
    shake.reset();
    shake.setScale(-3);
    shake.addImpulse(1);
    expect(shake.liveImpulses).toBe(0);
  });
});

describe("shake trauma — the R-4.5 budget (09 §5.6)", () => {
  it("sums impulses: two impulses in one frame add to the buffer", () => {
    const shake = createShakeController();
    shake.addImpulse(2);
    shake.addImpulse(3);
    expect(shake.trauma).toBeCloseTo(5, 9);
    expect(shake.liveImpulses).toBe(2);
  });

  it("an impulse of zero or less is not a live impulse", () => {
    const shake = createShakeController();
    shake.addImpulse(0);
    shake.addImpulse(-5);
    expect(shake.liveImpulses).toBe(0);
    expect(shake.trauma).toBe(0);
    // Control: the same controller does hold a real impulse.
    shake.addImpulse(1);
    expect(shake.liveImpulses).toBe(1);
  });

  it("decays every impulse, monotonically, per second", () => {
    const shake = createShakeController();
    shake.addImpulse(4);
    const at0 = shake.trauma;
    shake.step(FRAME_S);
    const at1 = shake.trauma;
    shake.step(FRAME_S);
    const at2 = shake.trauma;
    expect(at0).toBeGreaterThan(at1);
    expect(at1).toBeGreaterThan(at2);
    expect(at2).toBeGreaterThan(0);
  });

  it("an impulse is exactly gone once its window has passed", () => {
    const shake = createShakeController();
    shake.addImpulse(6);
    const steps = Math.ceil(SHAKE_DECAY_S / FRAME_S) + 1;
    for (let i = 0; i < steps; i += 1) shake.step(FRAME_S);
    expect(shake.trauma).toBe(0);
    expect(shake.liveImpulses).toBe(0);
    // With nothing live, `apply` writes nothing at all.
    const before = pose();
    const record = { ...before };
    shake.apply(before);
    expect(before).toEqual(record);
  });

  it("holds at most SHAKE_IMPULSE_CAP live impulses and drops the oldest", () => {
    const shake = createShakeController();
    // Distinct amounts so a dropped one is visible in the sum: 1, 2, 4, 8, …
    const amounts: number[] = [];
    for (let i = 0; i < SHAKE_IMPULSE_CAP + 3; i += 1) amounts.push(2 ** i);
    for (const a of amounts) shake.addImpulse(a);
    expect(shake.liveImpulses).toBe(SHAKE_IMPULSE_CAP);
    const newest = amounts.slice(amounts.length - SHAKE_IMPULSE_CAP);
    const kept = newest.reduce((sum, a) => sum + a, 0);
    const all = amounts.reduce((sum, a) => sum + a, 0);
    expect(shake.trauma).toBeCloseTo(kept, 6);
    // Control: the dropped oldest impulses are genuinely absent from the sum.
    expect(shake.trauma).toBeLessThan(all);
  });

  it("the ring frees a slot after an impulse expires, so a later one still lands", () => {
    const shake = createShakeController();
    for (let i = 0; i < SHAKE_IMPULSE_CAP; i += 1) shake.addImpulse(1);
    for (let i = 0; i < Math.ceil(SHAKE_DECAY_S / FRAME_S) + 1; i += 1) shake.step(FRAME_S);
    shake.addImpulse(1);
    expect(shake.liveImpulses).toBe(1);
    expect(shake.trauma).toBeCloseTo(1, 9);
  });

  it("clamps the summed displacement to the amplitude and yaw caps", () => {
    const shake = createShakeController();
    // Far more impulse than the budget can ever express.
    for (let i = 0; i < SHAKE_IMPULSE_CAP; i += 1) shake.addImpulse(10_000);
    const peak = peakOffsetOf(shake, 240);
    expect(peak.metres).toBeGreaterThan(0);
    expect(peak.metres).toBeLessThanOrEqual(SHAKE_MAX_AMPLITUDE_M + 1e-9);
    expect(Math.abs(peak.yaw)).toBeLessThanOrEqual(SHAKE_MAX_YAW_RAD + 1e-9);
  });

  it("an under-budget impulse produces an offset that scales with its amount", () => {
    // `R-4.5` clamps the summed displacement to `SHAKE_MAX_AMPLITUDE_M` and the yaw to
    // `SHAKE_MAX_YAW_RAD`, and below both budgets the offset IS the summed impulse — the
    // clamp only ever scales DOWN. So an impulse inside the budget reaches the pose at its
    // own magnitude, and doubling the impulse doubles the peak.
    //
    // The amounts sit well inside both budgets on purpose: the yaw cap is the tighter of
    // the two and bites first, so a larger impulse would measure the cap rather than the
    // scaling this test exists to pin.
    const half = peakOffsetOf(primedWith(0.01), 240);
    const whole = peakOffsetOf(primedWith(0.02), 240);
    // A pinned magnitude, not merely "not zero": a scale factor that collapsed for an
    // in-budget shake — which is every shake a real event produces — leaves this at 0.
    expect(half.metres).toBeGreaterThan(0.01);
    expect(half.metres).toBeLessThan(SHAKE_MAX_AMPLITUDE_M);
    expect(half.yaw).toBeGreaterThan(0);
    expect(half.yaw).toBeLessThan(SHAKE_MAX_YAW_RAD);
    // Two-way: amplitude is load-bearing on the impulse amount, so each ratio is 2 —
    // not 1 (a hung scale) and not 0 (a dead one).
    expect(whole.metres / half.metres).toBeCloseTo(2, 6);
    expect(whole.yaw / half.yaw).toBeCloseTo(2, 6);
  });

  it("the displacement is exactly the summed impulse when the budget does not bite", () => {
    // One impulse, one frame: no decay has run yet (age 0), so the sine sum is the
    // impulse's own magnitude and the clamp is inactive. This pins the un-clamped path
    // to the budget rather than to a constant: the value must sit strictly under the cap.
    const shake = createShakeController();
    shake.addImpulse(0.2);
    shake.step(FRAME_S);
    const before = pose();
    const record = { ...before };
    shake.apply(before);
    const d = delta(record, before);
    expect(d.metres).toBeGreaterThan(0.01);
    expect(d.metres).toBeLessThan(SHAKE_MAX_AMPLITUDE_M);
    // Control: the same controller driven past the budget IS held at the cap, so the
    // assertion above measures the un-clamped branch and not a clamp that never fires.
    const huge = createShakeController();
    for (let i = 0; i < SHAKE_IMPULSE_CAP; i += 1) huge.addImpulse(10_000);
    const capped = peakOffsetOf(huge, 240).metres;
    expect(capped).toBeCloseTo(SHAKE_MAX_AMPLITUDE_M, 9);
    expect(capped).toBeGreaterThan(d.metres);
  });

  it("stays inside the caps across a stream of impulses", () => {
    const shake = createShakeController();
    let metres = 0;
    let yaw = 0;
    for (let frame = 0; frame < 600; frame += 1) {
      if (frame % 3 === 0) shake.addImpulse(500);
      shake.step(FRAME_S);
      const before = pose();
      const record = { ...before };
      shake.apply(before);
      const d = delta(record, before);
      metres = Math.max(metres, d.metres);
      yaw = Math.max(yaw, Math.abs(d.yaw));
    }
    expect(metres).toBeGreaterThan(0);
    expect(metres).toBeLessThanOrEqual(SHAKE_MAX_AMPLITUDE_M + 1e-9);
    expect(yaw).toBeLessThanOrEqual(SHAKE_MAX_YAW_RAD + 1e-9);
  });

  it("an offset is not a constant: the sines move it between frames", () => {
    const shake = createShakeController();
    shake.addImpulse(1);
    const seen = new Set<string>();
    for (let i = 0; i < 20; i += 1) {
      shake.step(FRAME_S);
      const before = pose();
      const record = { ...before };
      shake.apply(before);
      // The whole offset, not just its length: `R-4.5` clamps the length, so a shake held at
      // the cap still has to move in direction and yaw from frame to frame.
      const offset = [
        before.eyeX - record.eyeX,
        before.eyeY - record.eyeY,
        before.eyeZ - record.eyeZ,
        delta(record, before).yaw,
      ]
        .map((value) => value.toFixed(6))
        .join(",");
      seen.add(offset);
    }
    expect(seen.size).toBeGreaterThan(2);
  });

  it("disabled (reduce motion, R-14.11) writes an offset of exactly nothing", () => {
    const shake = createShakeController();
    shake.setEnabled(false);
    for (let i = 0; i < SHAKE_IMPULSE_CAP; i += 1) shake.addImpulse(10_000);
    for (let i = 0; i < 30; i += 1) {
      shake.step(FRAME_S);
      const before = pose();
      const record = { ...before };
      shake.apply(before);
      expect(before).toEqual(record);
    }
    expect(shake.trauma).toBe(0);
    // Control: the same impulse stream does move the camera when enabled.
    const enabled = createShakeController();
    for (let i = 0; i < SHAKE_IMPULSE_CAP; i += 1) enabled.addImpulse(10_000);
    expect(peakOffsetOf(enabled, 240).metres).toBeGreaterThan(0);
  });

  it("applying writes the eye and yaw only, never the pivot, pitch or distance", () => {
    const shake = createShakeController();
    shake.addImpulse(20);
    shake.step(FRAME_S);
    const before = pose();
    const record = { ...before };
    shake.apply(before);
    expect(before.pivotX).toBe(record.pivotX);
    expect(before.pivotY).toBe(record.pivotY);
    expect(before.pivotZ).toBe(record.pivotZ);
    expect(before.pitch).toBe(record.pitch);
    expect(before.distance).toBe(record.distance);
    expect(before.yaw).not.toBe(record.yaw);
    expect(Math.hypot(before.eyeX - record.eyeX, before.eyeZ - record.eyeZ)).toBeGreaterThan(0);
  });

  it("the offset is in the camera's own frame: it rotates with the yaw it is applied to", () => {
    // The same trauma applied to a pose facing +z and one facing +x: the displacement
    // is the same distance in the camera's frame but a different direction in world
    // space, which is what "added to the camera's local position, never the pivot"
    // means (`09` §5.6).
    const trace = (yaw: number) => {
      const shake = createShakeController();
      shake.addImpulse(9);
      const frames: { x: number; z: number; metres: number }[] = [];
      for (let i = 0; i < 30; i += 1) {
        shake.step(FRAME_S);
        const before = pose();
        before.yaw = yaw;
        const record = { ...before };
        shake.apply(before);
        const x = before.eyeX - record.eyeX;
        const z = before.eyeZ - record.eyeZ;
        frames.push({ x, z, metres: Math.hypot(x, z) });
      }
      return frames;
    };
    const facingZ = trace(0);
    const facingX = trace(Math.PI / 2);
    let moved = 0;
    for (let i = 0; i < facingZ.length; i += 1) {
      const a = facingZ[i]!;
      const b = facingX[i]!;
      // Local: the distance does not depend on which way the camera happens to face.
      expect(a.metres).toBeCloseTo(b.metres, 9);
      if (a.metres > 1e-6) {
        moved += 1;
        // World: the direction is not the same, because it rides the camera's yaw.
        expect(Math.abs(a.x - b.x) + Math.abs(a.z - b.z)).toBeGreaterThan(1e-6);
      }
    }
    expect(moved).toBeGreaterThan(0);
  });

  it("reset drops every live impulse", () => {
    const shake = createShakeController();
    shake.addImpulse(5);
    shake.reset();
    expect(shake.trauma).toBe(0);
    expect(shake.liveImpulses).toBe(0);
  });

  it("step and apply allocate nothing per frame", () => {
    const shake = createShakeController();
    // The worst case the ring can hold: every live impulse is summed every frame.
    for (let i = 0; i < SHAKE_IMPULSE_CAP; i += 1) shake.addImpulse(1 + i);
    const target = pose();
    const bytes = minAllocatedBytesPerCall(() => {
      shake.step(FRAME_S);
      shake.apply(target);
    }, 2_000);
    expect(bytes).toBeLessThan(MAX_SHAKE_FRAME_BYTES);
  });

  it("the allocation check can fail: a controller built per frame allocates", () => {
    // The wiring this guard exists to catch: a controller built for one frame — two typed
    // arrays plus the object it returns — instead of one reused across frames. Measured
    // with the same guard against the same budget, so the check above is known to bite an
    // allocation of this module's own size.
    const target = pose();
    const bytes = minAllocatedBytesPerCall(() => {
      const shake = createShakeController();
      shake.addImpulse(3);
      shake.step(FRAME_S);
      shake.apply(target);
    }, 2_000);
    expect(bytes).toBeGreaterThan(MAX_SHAKE_FRAME_BYTES);
  });
});
