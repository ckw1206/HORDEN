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

/** Rules with no test naming them yet, each with the reason. */
const KNOWN_UNCOVERED: Readonly<Record<string, string>> = {
  "R-1.3": "implemented; existing tests cite it outside their titles",
  "R-2.2": "implemented in src (arena bounds, placement); no test cites it",
  "R-2.9": "not implemented as written: no Rapier capsule (deviation recorded in movement-system)",
  "R-2.13": "owned by P2 T1: the top of every obstacle is standable by the player",
  "R-3.15": "owned by P2 T1: a dash with no movement input goes along `aimYaw`",
  "R-3.16": "owned by P2 T1: dash charges recharge on one chained timer",
  "R-3.17": "owned by P2 T1: an airborne dash holds vertical velocity",
  "R-15.12":
    "owned by P2 T2 (no region or completion Essence in Survival) and T3 (boss tier Essence)",
  "R-3.4": "not implemented: air control (no jump or airborne state)",
  "R-3.5": "not implemented for the player: gravity applies to ballistic projectiles only",
  "R-3.6":
    "not implemented: jump (only an `it.fails` constant check names it, which the gate does not count)",
  "R-3.7": "not implemented: variable jump height",
  "R-3.8": "not implemented: dash (only the i-frame constant exists)",
  "R-3.9": "not implemented: dash charges",
  "R-3.11": "not implemented: stun and knockback resistance",
  "R-3.12": "not implemented: knockback model (an ability content field only)",
  "R-3.13": "holds by absence (no cast roots or slows movement); no test names it",
  "R-3.14":
    "partly implemented: read input, move, clamp, snap; stun/freeze gating, dash and gravity absent",
  "R-4.1": "render camera constants; no unit test names the rig (browser evidence owns it)",
  "R-4.3": "not implemented: camera collision push-in",
  "R-4.5": "not implemented: screen shake",
  "R-4.7": "render camera is read-only by construction; no test names the invariant",
  "R-11.19": "no MVP encounter spawns a mini-boss; existing tests cite it outside their titles",
  "R-12.6": "validated at content load; existing tests cite it outside their titles",
  "R-13.3": "implemented in sim/spawn/difficulty; existing tests cite it outside their titles",
  "R-13.7": "enforced under R-1.10 (region-clear award); no test names R-13.7",
  "R-14.7": "implemented (aim direction); existing tests cite it outside their titles",
  "R-15.2": "tier Essence is content data (enemies/tier-values); no test names it",
  "R-15.3": "partly implemented: region-clear awards only; no run-completion ledger yet",
  "R-15.6": "not implemented: Survival Essence award",
  "R-15.8": "creature stat schema; existing tests cite it outside their titles",
  "R-15.9": "not implemented: no meta multiplier cap in src",
  "R-18.2":
    "not implemented: nothing latches or consumes `pressed` bits; the loop hands one frame to every tick",
  "R-18.5":
    "not implemented: no heal scheduling or tick ordering (only R-7.10's dead-target discard)",
  "R-18.11": "enforced through R-8.11's phase lock; no test names R-18.11",
  "R-18.12": "no source cites it; implementation unverified",
  "R-18.13": "no source cites it; implementation unverified",
  "R-18.15": "meta stats are carried at bootstrap; no test names the hub-only purchase rule",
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
