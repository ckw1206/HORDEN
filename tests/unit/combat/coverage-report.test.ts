/**
 * The rule-coverage gate over the whole rulebook (`AGENTS.md` §3: a rule with no
 * check is a rule that will be dropped silently).
 *
 * Every rule ID in `01-core-rules.md` (any section) must be named by at least one
 * test (checker semantics: `tests/unit/combat/rule-coverage.ts`, test names, not
 * comments), or sit on {@link KNOWN_UNCOVERED} with a reason. The total comes from
 * parsing the rulebook, never from a literal.
 *
 * The gate fails in both directions: a rule that is uncovered and unlisted fails
 * (a new rule, or one that lost its test), and a listed rule that has become
 * covered fails (so the list only ever shrinks). Edit the list deliberately, in
 * review.
 *
 * Run: `pnpm run rule-coverage`
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { enumerateRulebookIds, gateVerdict, reportFromDisk } from "./rule-coverage";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");

/** One reason for a run of rule IDs that a later P4 branch (`15` §13.1) implements and tests. */
function laterBranch(reason: string, ids: readonly string[]): Record<string, string> {
  return Object.fromEntries(ids.map((id) => [id, reason]));
}

/** Rules with no test naming them yet, each with the reason. */
const KNOWN_UNCOVERED: Readonly<Record<string, string>> = {
  ...laterBranch("not implemented: lands with branch B4 (gear and loot)", [
    "R-24.4",
    "R-24.5",
    "R-24.8",
  ]),
  ...laterBranch("not implemented: lands with branch B6 (skill effects)", ["R-25.7"]),
  "R-1.3": "implemented; existing tests cite it outside their titles",
  "R-22.1": "retired (tombstone), replaced by R-22.12; no test can name a retired rule",
  "R-22.2": "retired (tombstone), replaced by R-22.13; no test can name a retired rule",
  "R-22.3": "retired (tombstone), replaced by R-22.14; no test can name a retired rule",
  "R-22.6": "retired (tombstone), replaced by R-22.15; no test can name a retired rule",
  "R-22.9":
    "constants retired by R-22.20 (the stat-clamp and heartwood constants it still lists are named by R-22.7 and R-22.8)",
  "R-4.3": "not implemented: camera collision push-in",
  "R-4.7": "render camera is read-only by construction; no test names the invariant",
  "R-11.19": "no MVP encounter spawns a mini-boss; existing tests cite it outside their titles",
  "R-11.26":
    "calibration targets measured with tools/balance-probe.mjs (D-569); no test asserts them yet",
  "R-12.6": "validated at content load; existing tests cite it outside their titles",
  "R-13.3": "implemented in sim/spawn/difficulty; existing tests cite it outside their titles",
  "R-13.7": "enforced under R-1.10 (region-clear award); no test names R-13.7",
  "R-14.7": "implemented (aim direction); existing tests cite it outside their titles",
  "R-15.2": "tier Essence is content data (enemies/tier-values); no test names it",
  "R-15.5": "retired (tombstone), replaced by R-15.15; no test can name a retired rule",
  "R-15.9": "retired (tombstone), replaced by R-15.15; no test can name a retired rule",
  "R-15.13": "retired (tombstone), replaced by R-15.15; no test can name a retired rule",
  "R-18.5":
    "not implemented: no heal scheduling or tick ordering (only R-7.10's dead-target discard)",
  "R-18.11": "enforced through R-8.11's phase lock; no test names R-18.11",
  "R-18.13": "no source cites it; implementation unverified",
  "R-18.20": "not implemented: reroll is not implemented",
};

describe("rulebook coverage gate", () => {
  const report = reportFromDisk(repoRoot);
  const verdict = gateVerdict(report, Object.keys(KNOWN_UNCOVERED));

  it("prints the measured coverage", () => {
    // eslint-disable-next-line no-console
    console.log(
      `rule-coverage (checker semantics): ${report.covered.length}/${report.ids.length} covered; ` +
        `known uncovered: ${report.uncovered.length}`,
    );
    expect(report.covered.length + report.uncovered.length).toBe(report.ids.length);
  });

  it("the denominator is every rule header in the rulebook", () => {
    const rulebook = readFileSync(join(repoRoot, "docs/design/01-core-rules.md"), "utf8");
    expect(report.ids).toEqual(enumerateRulebookIds(rulebook));
    expect(report.ids.length).toBeGreaterThan(0);
  });

  it("no rule is uncovered unless it is on the known-uncovered list", () => {
    expect(
      verdict.newlyUncovered,
      "add a test naming each rule ID, or list it with a reason",
    ).toEqual([]);
  });

  it("every listed rule is still uncovered (the list shrinks as tests land)", () => {
    expect(verdict.nowCovered, "now covered: delete these from KNOWN_UNCOVERED").toEqual([]);
  });

  it("every listed rule exists in the rulebook and carries a reason", () => {
    expect(verdict.unknownListed).toEqual([]);
    for (const [id, reason] of Object.entries(KNOWN_UNCOVERED)) {
      expect(reason.trim().length, `${id} needs a reason`).toBeGreaterThan(0);
    }
  });
});
