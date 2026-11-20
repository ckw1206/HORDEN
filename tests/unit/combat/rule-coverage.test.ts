/**
 * Tests for the rule-coverage checker.
 *
 * These are tests **about the checker**, not rule tests: a test name here cites
 * the gate (`15` §5) rather than an `R-*` ID, because the checker is the thing
 * that verifies rule tests exist. The gate itself — every rulebook ID naming at
 * least one test, or sitting on the reviewed known-uncovered list — is enforced
 * by `coverage-report.test.ts`; a synthetic universe below exercises both of its
 * directions.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  collectSourceFiles,
  coverageReport,
  enumerateRulebookIds,
  exitCodeFor,
  gateVerdict,
  reportFromDisk,
  testNamesIn,
} from "./rule-coverage";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("rule-coverage checker (15 §5)", () => {
  it("15 §5: enumerates every rule header in the rulebook, in every section", () => {
    const rulebook = readFileSync(join(repoRoot, "docs/design/01-core-rules.md"), "utf8");
    const ids = enumerateRulebookIds(rulebook);

    // An independent count of the rule header lines: the parse may not drop one,
    // and may not invent one from an in-prose mention.
    const headerLines = rulebook.split("\n").filter((l) => /^\*\*R-\d+\.\d+ — /.test(l));
    expect(ids).toHaveLength(headerLines.length);
    expect(ids).toHaveLength(new Set(ids).size);
    const sections = new Set(ids.map((id) => id.slice(2).split(".")[0]));
    // Sections 1..18 own rules, except 17 (the constants appendix); the gate once saw only 5-8.
    for (let n = 1; n <= 18; n += 1) {
      if (n !== 17) expect(sections.has(String(n)), `section ${n}`).toBe(true);
    }
  });

  it("15 §5: the enumeration reads rule headers only, not in-prose mentions", () => {
    const md = [
      "**R-2.1 — A rule.** Text citing R-2.2 and **R-2.3** in bold.",
      "**R-2.4 — Another.**",
    ].join("\n");
    expect(enumerateRulebookIds(md)).toEqual(["R-2.1", "R-2.4"]);
  });

  it("15 §5: gateVerdict fails on a new uncovered rule and on a listed rule that became covered", () => {
    const report = coverageReport(["R-1.1", "R-1.2", "R-1.3"], ["R-1.1 works"]);
    // R-1.2 and R-1.3 uncovered; only R-1.3 is listed.
    expect(gateVerdict(report, ["R-1.3"])).toEqual({
      newlyUncovered: ["R-1.2"],
      nowCovered: [],
      unknownListed: [],
    });
    // R-1.1 is covered but listed: the list must shrink. R-9.9 is not in the rulebook.
    expect(gateVerdict(report, ["R-1.1", "R-1.2", "R-1.3", "R-9.9"])).toEqual({
      newlyUncovered: [],
      nowCovered: ["R-1.1"],
      unknownListed: ["R-9.9"],
    });
    // The sanctioned direction: the list is exactly the uncovered set.
    expect(gateVerdict(report, ["R-1.2", "R-1.3"])).toEqual({
      newlyUncovered: [],
      nowCovered: [],
      unknownListed: [],
    });
  });

  it("15 §5: flags every ID with no test naming it (a synthetic universe missing one ID fails)", () => {
    // Direction one: an uncovered ID is reported uncovered. The universe is
    // synthetic so the assertion cannot depend on the rest of the suite; the
    // missing ID is chosen from the same set the real checker enumerates.
    const universe = ["R-6.1", "R-6.7", "R-6.13"];
    const names = ["R-6.1 works", "R-6.13 sets finalDamage"]; // R-6.7 absent
    const report = coverageReport(universe, names);

    expect(report.covered).toEqual(["R-6.1", "R-6.13"]);
    expect(report.uncovered).toEqual(["R-6.7"]);
    expect(report.uncovered).not.toHaveLength(0);
  });

  it("15 §5: accepts a universe where every ID is named (the sanctioned direction passes)", () => {
    // Direction two (AGENTS.md §6, "test both directions"): a universe whose
    // every ID has a naming test reports zero uncovered — the check is not
    // trivially red.
    const universe = ["R-6.1", "R-6.7", "R-6.13"];
    const names = ["R-6.1 works", "R-6.7 floors", "R-6.13 orders"];
    const report = coverageReport(universe, names);

    expect(report.uncovered).toEqual([]);
    expect(report.covered).toEqual(universe);
  });

  it("15 §5: matches IDs on exact substring in the test name, not across unrelated names", () => {
    // `R-6.1` must NOT be considered covered by a name mentioning only `R-6.13`:
    // a sloppy prefix match would make the gate vacuous.
    const report = coverageReport(["R-6.1"], ["R-6.13 sets finalDamage"]);
    expect(report.uncovered).toEqual(["R-6.1"]);
  });

  it("15 §5: parses test names from the it/test call sites in a source file", () => {
    // Deliberately uses IDs outside the rulebook (`R-99.*`) so this fixture cannot
    // masquerade as real rule coverage when the checker scans the test tree: a
    // fixture citing `R-6.7` would falsely mark `R-6.7` covered.
    const source = [
      'it("R-99.1: floors to MIN_DAMAGE", () => {});',
      "test('R-99.13: rejects the other order', () => {});",
      "it(`R-99.10: deterministic`, () => {});",
      "const x = it; // not a call, must not parse",
      'it.skip("R-99.2: modifier form", () => {});',
      'it.each([[1, 2]])("R-99.3: table form %s", () => {});',
      'it.each([[fn(1), (2)]])("R-99.4: nested parens in the table", () => {});',
    ].join("\n");
    expect(testNamesIn(source)).toEqual([
      "R-99.1: floors to MIN_DAMAGE",
      "R-99.13: rejects the other order",
      "R-99.10: deterministic",
      "R-99.2: modifier form",
      "R-99.3: table form %s",
      "R-99.4: nested parens in the table",
    ]);
  });

  it("15 §5: an it.fails title is not coverage, in any modifier position", () => {
    // `it.fails` passes while the rule is violated, so naming a rule there must not
    // count; a plain test and a different modifier alongside it still do.
    const source = [
      'it.fails("R-99.5: expected to fail", () => {});',
      'it.fails.each([[1]])("R-99.6: fails with a table %s", () => {});',
      'test.fails("R-99.7: test form", () => {});',
      'it("R-99.8: a real check", () => {});',
      'it.concurrent("R-99.9: other modifier", () => {});',
    ].join("\n");
    const names = testNamesIn(source);
    expect(names).toEqual(["R-99.8: a real check", "R-99.9: other modifier"]);
    const ids = ["R-99.5", "R-99.6", "R-99.7", "R-99.8", "R-99.9"];
    expect(coverageReport(ids, names).uncovered).toEqual(["R-99.5", "R-99.6", "R-99.7"]);
  });

  it("15 §5: the gate's exit code is 1 iff an ID is uncovered, 0 otherwise", () => {
    // The failure half of the gate, isolated from I/O so it is asserted directly.
    expect(exitCodeFor(coverageReport(["R-6.1"], []))).toBe(1);
    expect(exitCodeFor(coverageReport(["R-6.1"], ["R-6.1 does the thing"]))).toBe(0);
  });

  it("15 §5: the checker's own collector walks the test tree and finds TypeScript files", () => {
    const files = collectSourceFiles(join(repoRoot, "tests/unit/combat"));
    expect(files.some((f) => f.endsWith("damage-pipeline.test.ts"))).toBe(true);
  });

  it("15 §5: reports the R-6 (-owned) scope fully covered against the real test tree", () => {
    // The pipeline's own rules must all be covered by this change. `report` is
    // the same code path the standalone gate uses.
    const report = reportFromDisk(repoRoot, { scope: (id) => id.startsWith("R-6.") });
    expect(report.uncovered, `uncovered R-6 IDs: ${report.uncovered.join(", ")}`).toEqual([]);
    expect(report.covered).toHaveLength(13);
  });

  it("R-5.6/R-5.7: the targeting scope is fully covered against the real test tree", () => {
    // The existing checker is extended, not forked: the two R-5
    // IDs targeting owns must each have a naming test. `report` is the same
    // code path the standalone gate uses.
    const report = reportFromDisk(repoRoot, {
      scope: (id) => id === "R-5.6" || id === "R-5.7",
    });
    expect(report.uncovered, `uncovered targeting IDs: ${report.uncovered.join(", ")}`).toEqual([]);
    expect(report.covered).toEqual(["R-5.6", "R-5.7"]);
  });

  it("R-5.6: each of the seven strategies has a test naming R-5.6 and a discriminating case", () => {
    // Requirement 4b, checked mechanically: for every strategy token, the
    // targeting test file must contain a test whose NAME carries the strategy
    // and `R-5.6`, so a missing strategy cannot pass by being present only in
    // prose. Reading the source is the same disk-read the checker uses.
    const source = readFileSync(join(repoRoot, "tests/unit/combat/targeting.test.ts"), "utf8");
    const names = testNamesIn(source);
    const strategies = [
      "nearest",
      "lowest_health",
      "highest_health",
      "random_valid",
      "directional",
      "ground_targeted",
      "self_centered",
    ];
    for (const strategy of strategies) {
      const named = names.some((n) => n.includes(strategy) && n.includes("R-5.6"));
      expect(named, `no test name carrying ${strategy} and R-5.6`).toBe(true);
    }
  });

  it("15 §5: reports the R-8 (-owned status) scope fully covered against the real test tree", () => {
    // The R-8 section must be fully covered by its tests (the M2 gate runs the
    // whole 51-ID set; this asserts the R-8 share).
    const report = reportFromDisk(repoRoot, { scope: (id) => id.startsWith("R-8.") });
    expect(report.uncovered, `uncovered R-8 IDs: ${report.uncovered.join(", ")}`).toEqual([]);
    expect(report.covered).toHaveLength(12);
  });

  it("R-5.8/R-5.9/R-5.10/R-5.11: the projectile scope is fully covered against the real test tree", () => {
    // The existing checker is extended, not forked: the four R-5
    // IDs projectile motion, lifetime, spread and pierce own must each have a
    // naming test. `report` is the same code path the standalone gate uses.
    const report = reportFromDisk(repoRoot, {
      scope: (id) => id === "R-5.8" || id === "R-5.9" || id === "R-5.10" || id === "R-5.11",
    });
    expect(report.uncovered, `uncovered projectile IDs: ${report.uncovered.join(", ")}`).toEqual(
      [],
    );
    expect(report.covered).toEqual(["R-5.8", "R-5.9", "R-5.10", "R-5.11"]);
  });

  it("R-7.1–R-7.11 the health/death scope is fully covered against the real test tree", () => {
    // The existing checker is extended, not forked: every R-7 ID
    // this scope owns must each have a naming test. `report` is the same code
    // path the standalone gate uses.
    //
    // `R-7.11` is appended (the player's base health, `PLAYER_BASE_HEALTH`).
    // The expected array stays an EXACT ordered list — extended, never relaxed to a
    // subset check — so a future R-7 rule that lands without a naming test still
    // fails here rather than sliding past a weaker assertion. Note `R-7.11` sorts
    // after `R-7.10` lexicographically as well as numerically, so the checker's
    // ordering is unaffected by the two-digit suffix.
    const report = reportFromDisk(repoRoot, { scope: (id) => id.startsWith("R-7.") });
    expect(report.uncovered, `uncovered R-7 IDs: ${report.uncovered.join(", ")}`).toEqual([]);
    expect(report.covered).toEqual([
      "R-7.1",
      "R-7.2",
      "R-7.3",
      "R-7.4",
      "R-7.5",
      "R-7.6",
      "R-7.7",
      "R-7.8",
      "R-7.9",
      "R-7.10",
      "R-7.11",
    ]);
  });
});
