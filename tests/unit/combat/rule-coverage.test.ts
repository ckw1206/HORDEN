/**
 * Tests for the rule-coverage checker (`15` §5's measurable gate, task 21
 * requirement 3).
 *
 * These are tests **about the checker**, not rule tests: a test name here cites
 * the gate (`15` §5) rather than an `R-*` ID, because the checker is the thing
 * that verifies rule tests exist. The gate itself — every `R-5/6/7/8` ID naming
 * at least one test — is enforced by the checker's own report, pasted in the
 * task report; a synthetic universe below exercises both of its directions.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  EXPECTED_M2_IDS,
  collectSourceFiles,
  coverageReport,
  enumerateRulebookIds,
  exitCodeFor,
  reportFromDisk,
  testNamesIn,
} from "./rule-coverage";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("rule-coverage checker (15 §5)", () => {
  it("15 §5: enumerates exactly the M2 rule IDs from the rulebook, matching the brief's baseline", () => {
    const rulebook = readFileSync(join(repoRoot, "docs/design/01-core-rules.md"), "utf8");
    const ids = enumerateRulebookIds(rulebook);

    // The measured baseline is an assertion, not a comment: a rulebook change
    // that adds/drops/renumbers an ID fails here rather than passing with a
    // shifted denominator. M6-CAPABILITY raises the R-7 count from 10 to 11 by
    // appending `R-7.11` (the player's base health); the other three sections are
    // untouched, which this still asserts individually.
    expect(ids).toEqual([...EXPECTED_M2_IDS]);
    expect(ids).toHaveLength(52);
    expect(ids.filter((id) => id.startsWith("R-5."))).toHaveLength(17);
    expect(ids.filter((id) => id.startsWith("R-6."))).toHaveLength(13);
    expect(ids.filter((id) => id.startsWith("R-7."))).toHaveLength(11);
    expect(ids.filter((id) => id.startsWith("R-8."))).toHaveLength(11);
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
    // Deliberately uses IDs outside the 51-set (`R-99.*`) so this fixture cannot
    // masquerade as real rule coverage when the checker scans the test tree: a
    // fixture citing `R-6.7` would falsely mark `R-6.7` covered.
    const source = [
      'it("R-99.1: floors to MIN_DAMAGE", () => {});',
      "test('R-99.13: rejects the other order', () => {});",
      "it(`R-99.10: deterministic`, () => {});",
      "const x = it; // not a call, must not parse",
    ].join("\n");
    expect(testNamesIn(source)).toEqual([
      "R-99.1: floors to MIN_DAMAGE",
      "R-99.13: rejects the other order",
      "R-99.10: deterministic",
    ]);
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

  it("15 §5: reports the R-6 (T21-owned) scope fully covered against the real test tree", () => {
    // The pipeline's own rules must all be covered by this change. `report` is
    // the same code path the standalone gate uses.
    const report = reportFromDisk(repoRoot, { scope: (id) => id.startsWith("R-6.") });
    expect(report.uncovered, `uncovered R-6 IDs: ${report.uncovered.join(", ")}`).toEqual([]);
    expect(report.covered).toHaveLength(13);
  });

  it("R-5.6/R-5.7 (T23): the targeting scope is fully covered against the real test tree", () => {
    // Task 23 extends the existing checker (it does not fork it): the two R-5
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

  it("15 §5: reports the R-8 (T24-owned status) scope fully covered against the real test tree", () => {
    // T24's own section must be fully covered by its tests (the M2 gate runs the
    // whole 51-ID set once every task has landed; this asserts T24's share now).
    const report = reportFromDisk(repoRoot, { scope: (id) => id.startsWith("R-8.") });
    expect(report.uncovered, `uncovered R-8 IDs: ${report.uncovered.join(", ")}`).toEqual([]);
    expect(report.covered).toHaveLength(11);
  });

  it("R-5.8/R-5.9/R-5.10/R-5.11 (T25): the projectile scope is fully covered against the real test tree", () => {
    // Task 25 extends the existing checker (it does not fork it): the four R-5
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

  it("R-7.1–R-7.11 (T22, M6-CAPABILITY): the health/death scope is fully covered against the real test tree", () => {
    // Task 22 extends the existing checker (it does not fork it): every R-7 ID
    // this scope owns must each have a naming test. `report` is the same code
    // path the standalone gate uses.
    //
    // M6-CAPABILITY appends `R-7.11` (the player's base health, `PLAYER_BASE_HEALTH`).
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
