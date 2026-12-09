/**
 * R-30.8: a stunned player's tint, icon and pulse. The look shows while the snapshot says
 * stunned and clears after; under reduceMotion the pulse period is 0 and the look is steady.
 */
import { describe, expect, it } from "vitest";
import type { InstancedMesh } from "three";
import { allocHandle } from "@/core/ecs";
import type { EntityHandle } from "@/core/ids";
import {
  STUN_ICON_SIZE_M,
  STUN_PULSE_PERIOD_TICKS,
  STUN_TINT_MULT,
  STATUS_LOOKS,
  VFX_SPRITES,
  createStatusFx,
  stunPulsePeriod,
  stunStrength,
  stunTintAt,
  type StatusFrame,
} from "@/render/effects";

const noop = {
  setStatusTint(): void {},
  clearStatusTint(): void {},
  setPoseHold(): void {},
};
const frame = (stunned: boolean): StatusFrame => ({
  entities: new Float32Array(0),
  entityHandles: new Float64Array(0),
  player: {
    handle: allocHandle(1, 0) as unknown as EntityHandle,
    x: 3,
    y: 0,
    z: 4,
    rotY: 0,
    grounded: true,
    stunned,
  },
});

describe("stun tint (R-30.8)", () => {
  it("R-30.8: uses the rulebook rows", () => {
    expect([...STUN_TINT_MULT]).toEqual([0.6, 0.6, 1.0]);
    expect(STUN_ICON_SIZE_M).toBe(0.7);
    expect(STUN_PULSE_PERIOD_TICKS).toBe(20);
  });

  it("R-30.8: pulses over 20 ticks and returns to the same value one period later", () => {
    const out = [1, 1, 1];
    const seen = new Set<number>();
    for (let t = 0; t < STUN_PULSE_PERIOD_TICKS; t += 1) seen.add(stunStrength(t, false));
    expect(seen.size).toBeGreaterThan(4);
    expect(stunStrength(7, false)).toBe(stunStrength(7 + STUN_PULSE_PERIOD_TICKS, false));
    stunTintAt(0, false, out);
    expect(out).toEqual([...STUN_TINT_MULT]);
  });

  it("R-30.8: is steady under reduceMotion: period 0, the full tint on every tick", () => {
    expect(stunPulsePeriod(true)).toBe(0);
    expect(stunPulsePeriod(false)).toBe(STUN_PULSE_PERIOD_TICKS);
    const out = [1, 1, 1];
    for (let t = 0; t < 40; t += 1) {
      stunTintAt(t, true, out);
      expect(out).toEqual([...STUN_TINT_MULT]);
    }
  });
});

describe("stun icon (R-30.8)", () => {
  const mesh = (fx: ReturnType<typeof createStatusFx>): InstancedMesh =>
    fx.root.children[0] as InstancedMesh;

  it("R-30.8: shows above the head while stunned and clears when the stun ends", () => {
    const fx = createStatusFx(noop, () => 1);
    fx.update(frame(false), 1);
    expect(fx.live).toBe(0);
    fx.update(frame(true), 1);
    expect(fx.live).toBe(1);
    const m = mesh(fx).instanceMatrix.array;
    expect(m[0]).toBeCloseTo(STUN_ICON_SIZE_M, 5);
    const look = STATUS_LOOKS.Stun;
    expect(look.sizeM).toBe(STUN_ICON_SIZE_M);
    expect([...look.tint]).toEqual([...STUN_TINT_MULT]);
    expect(look.sprite).toBe("star");
    expect(look.colour).toBe("status_stun");
    expect(look.priority).toBeGreaterThan(STATUS_LOOKS.Freeze.priority);
    expect(mesh(fx).geometry.getAttribute("aFx").array[3]).toBe(VFX_SPRITES.indexOf(look.sprite));
    expect(m[13]!).toBeCloseTo(1.7 * look.heightFrac, 3);
    expect(m[12]).toBe(3);
    expect(m[14]).toBe(4);
    expect(m[13]!).toBeGreaterThan(1.5);
    fx.update(frame(false), 1.1);
    expect(fx.live).toBe(0);
    expect(mesh(fx).visible).toBe(false);
  });

  it("R-30.8: turns with the clock normally and holds still under reduceMotion", () => {
    const fx = createStatusFx(noop, () => 1);
    const spin = (t: number, reduced: boolean): number => {
      fx.update(frame(true), t, null, reduced);
      return (mesh(fx).geometry.getAttribute("aFx").array as Float32Array)[2]!;
    };
    expect(spin(1, false)).not.toBe(spin(2, false));
    expect(spin(1, true)).toBe(0);
    expect(spin(2, true)).toBe(0);
  });

  it("R-30.8: is not drawn for a body the run-end clearing shrank away", () => {
    const fx = createStatusFx(noop, () => 1);
    fx.update(frame(true), 1, () => 0);
    expect(fx.live).toBe(0);
  });
});
