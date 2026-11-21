/**
 * The applied UI scale (`08` §11.1, §13; `DECISIONS.md` D-572): the largest step of the scale
 * list that is at most the player's setting and whose minimum window height the viewport meets.
 * The 0.8 floor always applies.
 */
import { describe, expect, it } from "vitest";
import type { UiScale } from "@/core/contracts";
import { appliedUiScale, UI_SCALE_CHOICES, UI_SCALE_MIN_HEIGHT } from "@/ui/settings";

describe("appliedUiScale (08 §11.1)", () => {
  it("states each step's minimum height", () => {
    expect(UI_SCALE_MIN_HEIGHT).toEqual({ 0.8: 0, 1: 0, 1.25: 520, 1.5: 680 });
  });

  // Rows: setting; columns: window heights 400, 519, 520, 679, 680, 1080.
  const HEIGHTS = [400, 519, 520, 679, 680, 1080] as const;
  const TABLE: readonly [UiScale, readonly UiScale[]][] = [
    [0.8, [0.8, 0.8, 0.8, 0.8, 0.8, 0.8]],
    [1, [1, 1, 1, 1, 1, 1]],
    [1.25, [1, 1, 1.25, 1.25, 1.25, 1.25]],
    [1.5, [1, 1, 1.25, 1.25, 1.5, 1.5]],
  ];

  it("covers every scale step", () => {
    expect(TABLE.map(([setting]) => setting)).toEqual(UI_SCALE_CHOICES);
  });

  for (const [setting, expected] of TABLE) {
    for (let i = 0; i < HEIGHTS.length; i++) {
      it(`setting ${setting} at ${HEIGHTS[i]}px tall applies ${expected[i]}`, () => {
        expect(appliedUiScale(setting, HEIGHTS[i]!)).toBe(expected[i]);
      });
    }
  }

  it("never clamps without a window (server rendering)", () => {
    expect(appliedUiScale(1.5, Number.POSITIVE_INFINITY)).toBe(1.5);
  });
});
