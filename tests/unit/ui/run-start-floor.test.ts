/**
 * `R-1.22` — the run-start floor (`08` §13): below the floor a guarded run start is refused. The
 * refusal is a pure decision on the window size, so it is tested headless, and the rulebook
 * values it reads are pinned here: a change to either constant without a matching rulebook
 * change fails. The refusal line names the minimum and the measured window in both locales.
 */

import { describe, expect, it } from "vitest";
import {
  refusesRunStart,
  runStartFloorNotice,
  VIEWPORT_FLOOR_H_PX,
  VIEWPORT_FLOOR_W_PX,
} from "@/ui";
import type { Locale } from "@/ui/root";

describe("R-1.22 — a guarded run start is refused below the floor", () => {
  it("pins the floor to the rulebook values", () => {
    expect(VIEWPORT_FLOOR_W_PX).toBe(960);
    expect(VIEWPORT_FLOOR_H_PX).toBe(540);
  });

  it.each([
    ["959 × 540", 959, 540],
    ["960 × 539", 960, 539],
    ["0 × 0", 0, 0],
  ])("refuses a run at %s", (_case, width, height) => {
    expect(refusesRunStart({ width, height })).toBe(true);
  });

  it.each([
    ["960 × 540", 960, 540],
    ["1280 × 720", 1280, 720],
  ])("starts a run at %s", (_case, width, height) => {
    expect(refusesRunStart({ width, height })).toBe(false);
  });
});

describe("R-1.22 — the refusal line names the minimum and the window, both locales", () => {
  const EXPECTED: Readonly<Record<Locale, string>> = {
    "en-US": "A run needs a window of at least 960 × 540. This window is 900 × 500.",
    "zh-Hant-TW": "開始冒險需要至少 960 × 540 的視窗。目前的視窗是 900 × 500。",
  };

  it.each(Object.keys(EXPECTED) as Locale[])("fills the minimum and the window in %s", (locale) => {
    expect(runStartFloorNotice(locale, { width: 900, height: 500 })).toBe(EXPECTED[locale]);
  });

  it("reads the measured window, not a fixed size", () => {
    expect(runStartFloorNotice("en-US", { width: 801, height: 451 })).toContain("801 × 451");
  });
});
