import { describe, expect, it } from "vitest";
import type { RunDifficulty } from "@/core/contracts";
import { fromSaveDifficulty, toSaveDifficulty } from "@/services/settings";

// Rule protected: R-11.5 (the difficulty set) across its two spellings (`12` §5.2).

const PAIRS: readonly (readonly [RunDifficulty, "easy" | "normal" | "hard"])[] = [
  ["Easy", "easy"],
  ["Normal", "normal"],
  ["Hard", "hard"],
];

describe("difficulty mapping (R-11.5)", () => {
  it.each(PAIRS)("%s maps to %s and back", (run, save) => {
    expect(toSaveDifficulty(run)).toBe(save);
    expect(fromSaveDifficulty(save)).toBe(run);
  });

  it("the three members stay distinct in both directions", () => {
    expect(new Set(PAIRS.map(([r]) => toSaveDifficulty(r))).size).toBe(3);
    expect(new Set(PAIRS.map(([, s]) => fromSaveDifficulty(s))).size).toBe(3);
  });
});
