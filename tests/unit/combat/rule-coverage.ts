/**
 * Rule-coverage checker (`AGENTS.md` §3: *"a rule with no check is a rule that
 * will be dropped silently"*).
 *
 * Every rule ID in `01-core-rules.md`, in every section, must resolve to at
 * least one test whose name contains that ID. This module enumerates the IDs from
 * the rulebook itself (nothing is hand-copied, so a rule added to the rulebook
 * enters the denominator at once), scans the test tree for test names, and
 * reports which IDs are uncovered.
 *
 * A rule header has the form `**R-<section>.<n> — …` (`AGENTS.md` §1); the em
 * dash after the ID is what distinguishes the definition site from an in-prose
 * mention. Rules whose tests have not yet landed are named in an explicit list
 * in `coverage-report.test.ts`, and {@link gateVerdict} fails both when a rule is
 * uncovered and unlisted and when a listed rule has become covered.
 *
 * The checker is a library plus a standalone entry point, not a gate of its own:
 * `coverage-report.test.ts` runs it against the real tree, and the unit test next
 * to this file exercises its pure functions directly.
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/** A rule ID such as `R-6.13`. */
export type RuleId = string;

/**
 * Parse the rulebook for every rule ID. A rule header is `**R-<section>.<n> — …`
 * — the em dash after the ID is what makes it a header (`01`'s authorship
 * convention), so an in-prose mention of a rule ID is not mistaken for its
 * definition site.
 */
export function enumerateRulebookIds(rulebookMarkdown: string): RuleId[] {
  const found = new Set<RuleId>();
  const header = /\*\*(R-(\d+)\.(\d+)) — /g;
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
 * names are pulled from the first string argument of `it(…)` / `test(…)`, with
 * the `.fails` / `.skip` / `.only` / `.concurrent` modifiers and the
 * `it.each(table)(title, …)` form accepted; the check is textual and
 * exact-substring ("a test whose name contains that ID"). An `it.each` title is
 * the template, so an ID written literally in it covers the rule once.
 *
 * An `it.fails` title is not coverage: that test passes while the rule is
 * violated, so it documents a gap rather than checking the rule, and its title is
 * skipped.
 */
export function testNamesIn(fileContents: string): string[] {
  const names: string[] = [];
  const pattern =
    /\b(?:it|test)((?:\.\w+)*)\s*(?:\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)\s*)?\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`([^`]*)`)/g;
  let match = pattern.exec(fileContents);
  while (match !== null) {
    const expectedToFail = (match[1] ?? "").split(".").includes("fails");
    if (!expectedToFail) names.push(match[2] ?? match[3] ?? match[4] ?? "");
    match = pattern.exec(fileContents);
  }
  return names;
}

/** Which of `ids` appear in at least one test name, as a whole token. */
export function coveredIds(ids: readonly RuleId[], testNames: readonly string[]): Set<RuleId> {
  const covered = new Set<RuleId>();
  for (const id of ids) {
    if (testNames.some((name) => nameContainsId(name, id))) covered.add(id);
  }
  return covered;
}

/**
 * Whether `name` contains `id` as a whole rule ID. A plain `includes` is wrong:
 * `R-6.1` is a prefix of `R-6.13`, so a name citing only `R-6.13` would falsely
 * cover `R-6.1` and make the gate vacuous. The ID must not be followed by a
 * digit (`R-6.1` followed by `3` is `R-6.13`, a different ID); a trailing word
 * character is fine (`R-6.1:`). The end-of-name case is accepted.
 */
export function nameContainsId(name: string, id: RuleId): boolean {
  let from = 0;
  for (;;) {
    const at = name.indexOf(id, from);
    if (at === -1) return false;
    const after = name[at + id.length];
    if (after === undefined || !isDigit(after)) return true;
    from = at + 1;
  }
}

function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9";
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
export function coverageReport(
  ids: readonly RuleId[],
  testNames: readonly string[],
): CoverageReport {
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
 * counts every rule ID in the rulebook.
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

/**
 * The gate's pass/fail decision, separate from I/O so it is unit-testable: exit
 * 1 iff any in-scope ID is uncovered.
 */
export function exitCodeFor(report: CoverageReport): number {
  return report.uncovered.length > 0 ? 1 : 0;
}

/** How a report compares with the reviewed list of rules known to be uncovered. */
export interface GateVerdict {
  /** Uncovered and not on the list: a rule that lost (or never had) its test. */
  readonly newlyUncovered: readonly RuleId[];
  /** On the list but now covered: the list must shrink. */
  readonly nowCovered: readonly RuleId[];
  /** On the list but absent from the rulebook: a stale or mistyped entry. */
  readonly unknownListed: readonly RuleId[];
}

/**
 * Compare a report with the reviewed `knownUncovered` list. Pure, so both
 * failure directions are testable on a synthetic universe. The gate passes
 * exactly when all three arrays are empty.
 */
export function gateVerdict(
  report: CoverageReport,
  knownUncovered: readonly RuleId[],
): GateVerdict {
  const listed = new Set(knownUncovered);
  const inRulebook = new Set(report.ids);
  const uncovered = new Set(report.uncovered);
  return {
    newlyUncovered: report.uncovered.filter((id) => !listed.has(id)),
    nowCovered: [...listed]
      .filter((id) => inRulebook.has(id) && !uncovered.has(id))
      .sort(compareRuleIds),
    unknownListed: [...listed].filter((id) => !inRulebook.has(id)).sort(compareRuleIds),
  };
}

/**
 * The standalone gate a human runs (`pnpm exec vitest run` runs the unit test;
 * this is the script form). Prints the measured coverage and exits non-zero when
 * any in-scope ID is uncovered, so CI can gate on it. `--scope=R-6.` restricts
 * the failing set to one section (the gate); the default is every ID in the rulebook.
 */
export function runCli(argv: readonly string[], root: string): number {
  const scopeArg = argv.find((a) => a.startsWith("--scope="));
  const prefix = scopeArg === undefined ? "" : scopeArg.slice("--scope=".length);
  const scope = prefix === "" ? undefined : (id: RuleId) => id.startsWith(prefix);

  const report = reportFromDisk(root, scope === undefined ? {} : { scope });
  const total = report.ids.length;
  const covered = report.covered.length;
  // eslint-disable-next-line no-console
  console.log(`rule-coverage: ${covered}/${total} covered${prefix ? ` (scope ${prefix})` : ""}`);
  const code = exitCodeFor(report);
  if (code !== 0) {
    // eslint-disable-next-line no-console
    console.log(`uncovered: ${report.uncovered.join(", ")}`);
  }
  return code;
}
