import { describe, expect, it } from "vitest";
import {
  BLOOM_SETTING_DEFAULT,
  CAM_DISTANCE_SCALE_CHOICES,
  CAM_DISTANCE_SCALE_DEFAULT,
  clampCameraDistance,
  clampShakeIntensity,
  DAMAGE_NUMBERS_DEFAULT,
  SHAKE_INTENSITY_CHOICES,
  SHAKE_INTENSITY_DEFAULT,
} from "@/core/contracts";

// Rules protected: R-28.15, R-4.14, R-29.14, R-24.16 (the values and defaults the rulebook states).
describe("look-and-feel rulebook values", () => {
  it("pins every choice and default to its rule", () => {
    expect([...SHAKE_INTENSITY_CHOICES]).toEqual([0, 0.5, 1]); // R-28.15
    expect(SHAKE_INTENSITY_DEFAULT).toBe(1); // R-28.15: unchanged behaviour by default
    expect([...CAM_DISTANCE_SCALE_CHOICES]).toEqual([0.8, 1, 1.25]); // R-4.14
    expect(CAM_DISTANCE_SCALE_DEFAULT).toBe(1); // R-4.14
    expect(BLOOM_SETTING_DEFAULT).toBe(true); // R-29.14
    expect(DAMAGE_NUMBERS_DEFAULT).toBe(true); // R-24.16
  });

  it("clamps to the choices' range and sends a non-finite value to the default", () => {
    expect(clampShakeIntensity(-1)).toBe(0);
    expect(clampShakeIntensity(3)).toBe(1);
    expect(clampShakeIntensity(Number.NaN)).toBe(1);
    expect(clampCameraDistance(0)).toBe(0.8);
    expect(clampCameraDistance(5)).toBe(1.25);
    expect(clampCameraDistance(Number.NaN)).toBe(1);
  });

  it("R-28.15 R-4.14: snaps to the nearest choice, a midpoint to the larger; a choice is unchanged", () => {
    for (const c of SHAKE_INTENSITY_CHOICES) expect(clampShakeIntensity(c)).toBe(c);
    for (const c of CAM_DISTANCE_SCALE_CHOICES) expect(clampCameraDistance(c)).toBe(c);
    expect(clampShakeIntensity(0.7)).toBe(0.5);
    expect(clampShakeIntensity(0.8)).toBe(1);
    expect(clampShakeIntensity(0.25)).toBe(0.5);
    expect(clampCameraDistance(1.1)).toBe(1);
    expect(clampCameraDistance(1.2)).toBe(1.25);
    expect(clampCameraDistance(0.9)).toBe(1);
    expect(clampCameraDistance(1.125)).toBe(1.25);
  });
});
