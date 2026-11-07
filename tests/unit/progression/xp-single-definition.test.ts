// R-9.1 (AGENTS.md §1): an orb's base XP has one definition, the content tier row.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { TIER_VALUES } from "@/content/enemies";
import { XP_PER_TIER } from "@/sim/progression";

it("R-9.1: XP_PER_TIER carries exactly the content rows' xpValue for every tier", () => {
  expect(Object.keys(XP_PER_TIER).length).toBe(TIER_VALUES.size);
  TIER_VALUES.forEach((row, tier) => expect(XP_PER_TIER[tier]).toBe(row.xpValue));
});

it("R-9.1: the progression constants restate no tier XP number", () => {
  const src = readFileSync("src/sim/progression/constants.ts", "utf8");
  expect(src).not.toMatch(/\bbasic:\s*\d/);
  expect(src).toMatch(/TIER_VALUES/);
});
