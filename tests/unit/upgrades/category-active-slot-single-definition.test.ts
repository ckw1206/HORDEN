// R-10.9 (AGENTS.md §1, §3): which upgrade categories take an active slot has one definition,
// `CATEGORY_TAKES_ACTIVE_SLOT` in `core/content-enums`; the sim's refusal and the level-up overlay
// both read it, and `sim/upgrades` imports no runtime value from `sim/progression`.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { CATEGORY_TAKES_ACTIVE_SLOT } from "@/core/content-enums";

const READERS = [
  "src/sim/progression/run-progression.ts",
  "src/sim/upgrades/apply.ts",
  "src/ui/overlays/level-up/level-up-view.ts",
];

it("R-10.9: only NewAbility takes an active slot", () => {
  expect(Object.entries(CATEGORY_TAKES_ACTIVE_SLOT).filter(([, v]) => v)).toEqual([
    ["NewAbility", true],
  ]);
});

it("R-10.9: every reader imports the one record and restates no copy of it", () => {
  for (const path of READERS) {
    const src = readFileSync(path, "utf8");
    expect(src, path).toMatch(
      /import \{[^}]*\bCATEGORY_TAKES_ACTIVE_SLOT\b[^}]*\} from "@\/core\/content-enums"/,
    );
    expect(src, path).not.toMatch(/NewAbility:\s*true|new Set\(\["NewAbility"/);
  }
});

it("R-10.9: sim/upgrades imports only types from sim/progression", () => {
  const src = readFileSync("src/sim/upgrades/apply.ts", "utf8");
  expect(src).not.toMatch(/^import \{[^}]*\} from "\.\.\/progression/m);
});
