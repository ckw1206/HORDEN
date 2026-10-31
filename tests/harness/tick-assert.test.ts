import { describe, expect, it } from "vitest";
import { secondsToTicks } from "@/core/time";
import type { GameEvent } from "@/core/events";
import {
  countEvents,
  expectPhaseForTicks,
  expectTicksUntil,
  secondsToTickConst,
} from "./tick-assert";

// 14 §3 "Tick-count assertion helper" (R-1.1, R-14.3): boundary assertions are
// written in ticks, in `secondsToTicks()` units, never in wall time.
describe("harness/tick-assert", () => {
  describe("secondsToTickConst", () => {
    it("reuses core/time's conversion rather than restating the tick rate", () => {
      expect(secondsToTickConst(1)).toBe(secondsToTicks(1));
      expect(secondsToTickConst(0.5)).toBe(secondsToTicks(0.5));
    });
  });

  describe("expectTicksUntil", () => {
    it("counts ticks until a predicate holds, one whole tick at a time", () => {
      let ticks = 0;
      const stepper = { step: (n: number) => void (ticks += n) };
      const elapsed = expectTicksUntil(stepper, () => ticks >= 5, 10);
      expect(elapsed).toBe(5);
    });

    it("fails when the predicate never holds within the bound", () => {
      const stepper = { step: () => {} };
      expect(() => expectTicksUntil(stepper, () => false, 3)).toThrow();
    });
  });

  describe("expectPhaseForTicks", () => {
    it("asserts a phase holds for exactly n ticks", () => {
      let phase = "playing";
      let ticks = 0;
      const stepper = { step: (n: number) => void (ticks += n) };
      const reader = {
        get phase() {
          return phase;
        },
      };
      // The phase holds for the whole window -- passes.
      expect(() => expectPhaseForTicks(stepper, reader, "playing", 3)).not.toThrow();
      phase = "paused";
      expect(() => expectPhaseForTicks(stepper, reader, "paused", 2)).not.toThrow();
    });

    it("fails when the phase leaves the window early", () => {
      const phases = ["playing", "playing", "paused"];
      let i = 0;
      const stepper = { step: () => void i++ };
      const reader = {
        get phase() {
          return phases[Math.min(i, phases.length - 1)]!;
        },
      };
      expect(() => expectPhaseForTicks(stepper, reader, "playing", 3)).toThrow();
    });
  });

  describe("countEvents", () => {
    const fired = (kind: GameEvent["kind"]): GameEvent => ({ kind, tick: 0 }) as GameEvent;

    it("counts events of a kind in the buffer", () => {
      const buf = [fired("AbilityFired"), fired("DamageDealt"), fired("AbilityFired")];
      expect(countEvents(buf, "AbilityFired")).toBe(2);
      expect(countEvents(buf, "DamageDealt")).toBe(1);
    });

    it("counts zero for a kind not present", () => {
      expect(countEvents([fired("DamageDealt")], "AbilityFired")).toBe(0);
    });
  });
});
