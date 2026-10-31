// The determinism-lint control (14-testing.md §10, two rows).
//
// `14` §10 assigns the "Forbidden sim sources" lint to `src/sim/**`, and
// `15-roadmap.md` §5 puts **`src/sim/**` in M1's write scope, not M0's** — M0
// freezes the layer model, it does not build the engine. M0 therefore does NOT
// ship the determinism lint, and the brief's condition says: implement the
// negative test as an assertion the RULE SET IS LOADABLE and defer the lint.
// The M0 half is the assertion below: if a runner deletes the determinism
// override from `.eslintrc.cjs`, or the dependency-cruiser rule set stops
// loading, this test fails -- the negative control that keeps the gate live.
//
// What is deferred to M1: the "Forbidden-source negative test" row proper --
// planting `Math.random`, `Date.now`, `performance.now`, `Array.sort` in a
// fixture and asserting the lint REPORTS each. That requires the lint itself,
// which lands with `src/sim/**`.
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

type RuleEntry = string | [string, ...unknown[]];
type EslintOverride = { files?: string[]; rules?: Record<string, RuleEntry> };
type EslintConfig = { overrides?: EslintOverride[] };
type CruiserRule = { name: string; severity?: string };
type CruiserConfig = { forbidden?: CruiserRule[] };

describe("determinism lint -- the rule set is loadable (M1 ships the lint)", () => {
  it(".eslintrc.cjs loads and carries the IR-9 determinism override for sim/content", () => {
    const cfg = require("../../.eslintrc.cjs") as EslintConfig;
    const override = (cfg.overrides ?? []).find((o) =>
      (o.files ?? []).some((f) => f.includes("src/sim")),
    );
    expect(override, "the IR-9 override scoped to src/sim must exist").toBeDefined();

    const rules = override!.rules ?? {};
    for (const rule of [
      "no-restricted-globals",
      "no-restricted-properties",
      "no-restricted-syntax",
    ]) {
      const entry = rules[rule];
      expect(entry, `override must set ${rule}`).toBeDefined();
      expect(entry![0], `${rule} must be at error severity`).toBe("error");
    }

    // The four constructs 14 §10's negative-test row plants. `Math.random`,
    // `Date.now` and `performance.now` are banned properties; `setTimeout` /
    // `setInterval` (the timing constructs) are banned call expressions, and
    // `Array.sort` is M1's addition alongside the four -- assert the ones this
    // file already encodes so the rule cannot silently empty out.
    const props = JSON.stringify(rules["no-restricted-properties"]);
    expect(props).toContain("random");
    expect(props).toContain("now");
    const syntax = JSON.stringify(rules["no-restricted-syntax"]);
    expect(syntax).toContain("setTimeout");
    expect(syntax).toContain("setInterval");
  });

  it("dependency-cruiser config loads and states the layer rules (IR-0…IR-8)", () => {
    const cfg = require("../../dependency-cruiser.config.cjs") as CruiserConfig;
    const names = (cfg.forbidden ?? []).map((r) => r.name);
    for (const required of [
      "no-circular",
      "core-imports-nothing",
      "content-imports-only-core",
      "sim-no-upward",
      "sim-no-browser-libs",
      "services-no-upward",
      "services-no-browser-libs",
      "idb-only-in-save",
      "render-sim-surface-only",
      "ui-no-sim",
      "app-no-importers",
      "no-internal-subtree",
    ]) {
      expect(names, `depcruise rule ${required} must exist`).toContain(required);
    }
    const deep = names.filter((n) => n.startsWith("no-deep-import-into-"));
    expect(deep.length, "one no-deep-import rule per layer").toBe(7);
  });
});
