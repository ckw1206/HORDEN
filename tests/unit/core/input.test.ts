import { describe, expect, it } from "vitest";
import { INPUT_BUTTON } from "@/core/input";

// R-14.6 / 02 §3.5: buttons and pressed are u16 bitfields with the fixed layout
// JUMP=1, DASH=2, ULTIMATE=4, LOCK_ON=8, INTERACT=16 (one bit position each).
describe("core/input INPUT_BUTTON", () => {
  it("gives each action a single distinct bit", () => {
    const bits = Object.values(INPUT_BUTTON);
    expect(new Set(bits).size).toBe(bits.length);
    for (const bit of bits) {
      expect(bit & (bit - 1)).toBe(0); // a power of two has one set bit
    }
  });

  it("matches R-14.6's layout in ascending order", () => {
    const bits = [
      INPUT_BUTTON.JUMP,
      INPUT_BUTTON.DASH,
      INPUT_BUTTON.ULTIMATE,
      INPUT_BUTTON.LOCK_ON,
      INPUT_BUTTON.INTERACT,
    ];
    for (let i = 1; i < bits.length; i++) {
      expect(bits[i]).toBe(bits[i - 1]! * 2);
    }
  });
});
