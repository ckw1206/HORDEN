import { describe, expect, it } from "vitest";
import { TICKS_PER_SECOND } from "@/core/time";
import { createFixedClock } from "./clock-fixture";

// 14 §3: the fixed clock is the manual SimClock (R-14.12). A test can only ever
// advance it by whole ticks; it must be impossible for the suite to observe or
// advance wall-clock time. These tests pin the fixture's contract, not the
// `core/time` rule (that one is `tests/unit/core/time.test.ts`).
describe("harness/clock-fixture", () => {
  it("starts at tick 0 with no accumulator", () => {
    const clock = createFixedClock();
    expect(clock.tick).toBe(0);
    expect(clock.accumulator).toBe(0);
  });

  describe("step", () => {
    it("advances by exactly n ticks", () => {
      const clock = createFixedClock();
      clock.step(1);
      expect(clock.tick).toBe(1);
      clock.step(59);
      expect(clock.tick).toBe(TICKS_PER_SECOND);
    });

    it("advances in whole-tick units only and never accumulates wall time", () => {
      const clock = createFixedClock();
      clock.step(3);
      clock.step(4);
      expect(clock.tick).toBe(7);
      expect(clock.accumulator).toBe(0);
    });

    it("rejects a fractional tick advance rather than rounding it", () => {
      const clock = createFixedClock();
      expect(() => clock.step(0.5)).toThrow(RangeError);
      expect(clock.tick).toBe(0);
    });

    it("rejects a negative tick advance", () => {
      const clock = createFixedClock();
      expect(() => clock.step(-1)).toThrow(RangeError);
    });
  });

  it("accepts a non-zero start tick, for a fixture resumed mid-run", () => {
    const clock = createFixedClock({ startTick: 120 });
    expect(clock.tick).toBe(120);
  });
});
