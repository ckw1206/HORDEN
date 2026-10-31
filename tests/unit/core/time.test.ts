import { describe, expect, it } from "vitest";
import { TICKS_PER_SECOND, secondsToTicks } from "@/core/time";

// R-1.1: one tick = 1/60 s; TICKS_PER_SECOND = 60; secondsToTicks(s) = round(s * 60).
describe("core/time", () => {
  it("derives the tick rate from R-1.1 as 1 tick per 1/60 s", () => {
    expect(TICKS_PER_SECOND).toBe(60);
    expect(1 / TICKS_PER_SECOND).toBeCloseTo(1 / 60);
  });

  describe("secondsToTicks", () => {
    it("converts a whole second", () => {
      expect(secondsToTicks(1)).toBe(60);
    });
    it("rounds to the nearest tick", () => {
      expect(secondsToTicks(0.4)).toBe(24);
    });
    it("rounds fractional ticks up at the midpoint", () => {
      // 0.0083 s * 60 = 0.498 -> 0 ticks; 0.0084 * 60 = 0.504 -> 1 tick
      expect(secondsToTicks(0.0083)).toBe(0);
      expect(secondsToTicks(0.0084)).toBe(1);
    });
    it("returns 0 for zero seconds", () => {
      expect(secondsToTicks(0)).toBe(0);
    });
  });
});
