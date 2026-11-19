import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  FLIPBOOK_ATLAS_PX,
  FLIPBOOK_CELL_PX,
  FLIPBOOK_FPS_MAX,
  FLIPBOOK_FRAMES_MAX,
  FLIPBOOK_PAD_PX,
  MARK_LIVE_MAX,
  MARK_S,
  SOFT_FADE_M,
} from "@/render/effects";

/**
 * R-32.6 pins every constant of the R-32 table to the rulebook, so a value changed in `src` (or in
 * the rulebook) on one side only fails here.
 */

const RULES = readFileSync("docs/design/01-core-rules.md", "utf8");
const START = RULES.indexOf("## 32. Skill effect upgrade");
const SECTION = RULES.slice(START, RULES.indexOf("## Deferred (needs a decision)", START));
const ROWS = new Map(
  [...SECTION.matchAll(/^\| `([A-Z_]+)` \| ([^|]+) \|/gm)].map(
    (m) => [m[1]!, m[2]!.trim()] as const,
  ),
);

const CODE: Readonly<Record<string, number>> = {
  FLIPBOOK_ATLAS_PX,
  FLIPBOOK_CELL_PX,
  FLIPBOOK_PAD_PX,
  FLIPBOOK_FRAMES_MAX,
  FLIPBOOK_FPS_MAX,
  SOFT_FADE_M,
  MARK_LIVE_MAX,
  MARK_S,
};

describe("R-32.6 constants", () => {
  it("R-32.6: the table lists every constant the pin knows, and no other", () => {
    expect([...ROWS.keys()].sort()).toEqual(Object.keys(CODE).sort());
  });

  it.each(Object.keys(CODE))("R-32.6: %s equals the rulebook's value", (name) => {
    expect(Number(ROWS.get(name))).toBeCloseTo(CODE[name]!, 12);
  });
});
