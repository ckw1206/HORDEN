import { describe, expect, it } from "vitest";
import { EPS_NORM, clamp, moveTowards, normalize } from "@/core/math";

describe("core/math", () => {
  describe("clamp", () => {
    it("returns the value when within bounds", () => {
      expect(clamp(5, 0, 10)).toBe(5);
    });
    it("clamps below the minimum", () => {
      expect(clamp(-1, 0, 10)).toBe(0);
    });
    it("clamps above the maximum", () => {
      expect(clamp(11, 0, 10)).toBe(10);
    });
  });

  describe("moveTowards", () => {
    it("steps exactly maxDelta when the target is farther away", () => {
      expect(moveTowards(0, 10, 2)).toBe(2);
    });
    it("stops exactly at the target when within maxDelta", () => {
      expect(moveTowards(9, 10, 2)).toBe(10);
    });
    it("steps toward a negative target", () => {
      expect(moveTowards(0, -10, 3)).toBe(-3);
    });
    it("does not overshoot a negative target", () => {
      expect(moveTowards(-9, -10, 2)).toBe(-10);
    });
  });

  describe("normalize", () => {
    it("returns a unit vector for a normal input", () => {
      const v = normalize({ x: 3, y: 4 });
      expect(v.x).toBeCloseTo(0.6);
      expect(v.y).toBeCloseTo(0.8);
    });
    it("returns zero for a vector shorter than EPS_NORM (R-18.18)", () => {
      // R-18.18 guards against NaN from normalizing a near-zero vector.
      expect(normalize({ x: EPS_NORM / 2, y: 0 })).toEqual({ x: 0, y: 0 });
    });
    it("returns zero for an exactly-zero vector", () => {
      expect(normalize({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
    });
  });
});
