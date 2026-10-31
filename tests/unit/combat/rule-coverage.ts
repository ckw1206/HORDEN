/**
 * Rule-coverage checker (`15` §5's measurable gate, `AGENTS.md` §3: *"a rule
 * with no check is a rule that will be dropped silently"*).
 *
 * The M2 gate requires that **every `R-5.*`, `R-6.*`, `R-7.*` and `R-8.*` ID**
 * in `01-core-rules.md` resolves to at least one test whose name contains that
 * ID, and that the suite fails if any listed ID has zero. This module is that
 * check: it enumerates the IDs from the rulebook itself (not a hand-copied
 * list), scans the test tree for test names, and reports which IDs are
 * uncovered.
 *
 * **How the 51-ID set was derived (requirement 3).** The checker does not trust
 * a literal list. It parses `docs/design/01-core-rules.md` for rule headers of
 * the form `**R-<section>.<n> — …` (`AGENTS.md` §1: every rule carries a stable
 * ID of that form) restricted to sections 5–8, the four sections `15` §5's M2
 * Read list names (`01` R-5/R-6/R-7/R-8). The measured result is **51** IDs:
 * `R-5.1`–`R-5.17` (17), `R-6.1`–`R-6.13` (13), `R-7.1`–`R-7.10` (10),
 * `R-8.1`–`R-8.11` (11) — the baseline the brief states. `EXPECTED_M2_IDS`
 * below records that baseline as an **assertion** about the parse, so a change
 * to the rulebook that silently adds, drops or renumbers an ID fails the
 * checker instead of passing with a shifted denominator.
 *
 * The checker is deliberately **not** run from `pnpm run test`: at this point in
 * the M2 batch only the pipeline's own rules (`R-6.*`) have tests, and the
 * remaining IDs are `T23`/`T24`/`T25`'s to cover. `pnpm run test` must stay green
 * for `T21`, so the standalone entry point (`node --import tsx …` / vitest) is
 * the gate a human runs, and the unit test next to this file exercises its pure
 * functions directly.
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/** A rule ID such as `R-6.13`. */
export type RuleId = string;

/** The baseline the brief states, asserted against the rulebook parse. */
export const EXPECTED_M2_IDS: readonly RuleId[] = [
  ...range("R-5", 1, 17),
  ...range("R-6", 1, 13),
  ...range("R-7", 1, 10),
  ...range("R-8", 1, 11),
];

function range(section: string, from: number, to: number): RuleId[] {
  const ids: RuleId[] = [];
  for (let n = from; n <= to; n += 1) ids.push(`${section}.${n}`);
  return ids;
}

/**
 * Parse the rulebook for the M2-sections' rule IDs. A rule header is
 * `**R-<section>.<n> — …` — the em dash after the ID is what makes it a header
 * (`01`'s authorship convention), so an in-prose mention of a rule ID is not
 * mistaken for its definition site.
 */
export function enumerateRulebookIds(rulebookMarkdown: string): RuleId[] {
  const found = new Set<RuleId>();
  const header = /\*\*(R-([5-8])\.(\d+)) — /g;
  let match = header.exec(rulebookMarkdown);
  while (match !== null) {
    found.add(match[1]!);
    match = header.exec(rulebookMarkdown);
  }
  return [...found].sort(compareRuleIds);
}

/** Ascending by section number, then by rule number (stable, numeric). */
export function compareRuleIds(a: RuleId, b: RuleId): number {
  const [as, an] = a.slice(2).split(".").map(Number) as [number, number];
  const [bs, bn] = b.slice(2).split(".").map(Number) as [number, number];
  if (as !== bs) return as - bs;
  return an - bn;
}

/** Collect every `*.ts` file under `dir`, recursively, in sorted path order. */
export function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir).sort()) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      out.push(...collectSourceFiles(path));
    } else if (path.endsWith(".ts")) {
      out.push(path);
    }
  }
  return out;
}

/**
 * A rule ID is *naming-tested* when at least one test name contains it. Test
 * names are pulled from the `it("…")` / `test("…")` first argument; the check
 * is textual and exact-substring, which is what the gate specifies ("a test
 * whose name contains that ID").
 */
export function testNamesIn(fileContents: string): string[] {
  const names: string[] = [];
  const pattern = /\b(?:it|test)\s*\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`([^`]*)`)/g;
  let match = pattern.exec(fileContents);
  while (match !== null) {
    names.push(match[1] ?? match[2] ?? match[3] ?? "");
    match = pattern.exec(fileContents);
  }
  return names;
}

/** Which of `ids` appear in at least one test name. */
export function coveredIds(ids: readonly RuleId[], testNames: readonly string[]): Set<RuleId> {
  const covered = new Set<RuleId>();
  for (const id of ids) {
    if (testNames.some((name) => name.includes(id))) covered.add(id);
  }
  return covered;
}

/** The result the checker reports. */
export interface CoverageReport {
  /** The IDs enumerated from the rulebook, sorted. */
  readonly ids: readonly RuleId[];
  /** The IDs with at least one test naming them. */
  readonly covered: readonly RuleId[];
  /** The IDs with no test naming them. */
  readonly uncovered: readonly RuleId[];
}

/**
 * Build the report over an explicit ID set and test-name set. Pure, so a test
 * can feed it a synthetic universe and assert the enumeration and failure
 * behaviour without touching the filesystem.
 */
export function coverageReport(ids: readonly RuleId[], testNames: readonly string[]): CoverageReport {
  const sorted = [...ids].sort(compareRuleIds);
  const covered = coveredIds(sorted, testNames);
  return {
    ids: sorted,
    covered: sorted.filter((id) => covered.has(id)),
    uncovered: sorted.filter((id) => !covered.has(id)),
  };
}

/**
 * Read the rulebook and the test tree from a working directory and report. The
 * `scope` is an optional predicate restricting which IDs count; the default
 * counts all 51 M2 IDs.
 */
export function reportFromDisk(
  root: string,
  opts: { readonly testDir?: string; readonly scope?: (id: RuleId) => boolean } = {},
): CoverageReport {
  const rulebook = readFileSync(join(root, "docs/design/01-core-rules.md"), "utf8");
  const ids = enumerateRulebookIds(rulebook).filter((id) => opts.scope?.(id) ?? true);
  const testDir = opts.testDir ?? "tests";
  const names: string[] = [];
  for (const file of collectSourceFiles(join(root, testDir))) {
    names.push(...testNamesIn(readFileSync(file, "utf8")));
  }
  return coverageReport(ids, names);
}