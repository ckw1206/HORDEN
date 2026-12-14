/**
 * `services/save/migrations/index.ts` — the ordered migration chain, the one
 * place steps are listed (§6.3, `12-save.md`: "the ordered chain (the only
 * place steps are listed)"; "adding a version = one new file + one line here"). "Where migrations live: services/save/migrations/, one file per
 * step … Nothing outside services/save may import a migration" (§6.3).
 *
 * `SAVE_VERSION = "1.11"` lives here: the build's current save version sits with the chains it gates
 * (§6.4's "the build's `SAVE_VERSION`", `12-save.md`). It is the save's own number line — never
 * a content `schemaVersion`, never interchangeable (S6.1.2–S6.1.3, `12-save.md`).
 *
 * Four chains, one per record kind (`12-save.md` §16.2, D-475, §17): `PROFILE_CHAIN`,
 * `SETTINGS_CHAIN`, `CHARACTER_CHAIN` and `HISTORY_CHAIN`. Every version bump ships one step per
 * kind, so a bump that changes only the profile still carries the other kinds across it. The
 * settings and character chains start at `"1.1"` and the history chain at `"1.7"`, the oldest
 * version a shipped build wrote for each; an older record of those kinds is a chain gap (F5).
 *
 * Forward-only, per §6.4 + §7.1 step 3 (`12-save.md`): a record NEWER
 * than the build is refused, not migrated (§7.3 F4) — **the refusal
 * itself is the loader's**; this module's job is to expose enough for
 * it to classify: `planSteps(from, to)` distinguishes *equal* (zero steps,
 * §6.3.5), *older* (the ordered bridge), *newer* (`"newer-than-build"`)
 * and *unbridgeable* (`"chain-gap"` — §6.4 F5 material) in one call.
 */

import type { SaveEnvelope, SaveVersion } from "../types";
import { migrate_1_0_to_1_1, type MigrationStep } from "./step-1_0_to_1_1";
import { migrate_1_1_to_1_2 } from "./step-1_1_to_1_2";
import { migrate_1_2_to_1_3 } from "./step-1_2_to_1_3";
import { migrate_1_3_to_1_4 } from "./step-1_3_to_1_4";
import { migrate_1_4_to_1_5 } from "./step-1_4_to_1_5";
import { migrate_1_5_to_1_6 } from "./step-1_5_to_1_6";
import { migrate_1_6_to_1_7 } from "./step-1_6_to_1_7";
import { migrate_1_7_to_1_8 } from "./step-1_7_to_1_8";
import { migrate_1_8_to_1_9 } from "./step-1_8_to_1_9";
import { migrate_1_9_to_1_10 } from "./step-1_9_to_1_10";
import { migrate_1_10_to_1_11 } from "./step-1_10_to_1_11";
import { migrate_character_1_1_to_1_2, migrate_settings_1_1_to_1_2 } from "./identity-1_1_to_1_2";
import { migrate_character_1_2_to_1_3, migrate_settings_1_2_to_1_3 } from "./identity-1_2_to_1_3";
import { migrate_character_1_3_to_1_4, migrate_settings_1_3_to_1_4 } from "./identity-1_3_to_1_4";
import { migrate_character_1_4_to_1_5, migrate_settings_1_4_to_1_5 } from "./identity-1_4_to_1_5";
import { migrate_character_1_5_to_1_6, migrate_settings_1_5_to_1_6 } from "./identity-1_5_to_1_6";
import { migrate_character_1_6_to_1_7, migrate_settings_1_6_to_1_7 } from "./identity-1_6_to_1_7";
import { migrate_character_1_7_to_1_8, migrate_settings_1_7_to_1_8 } from "./identity-1_7_to_1_8";
import { migrate_character_1_8_to_1_9, migrate_settings_1_8_to_1_9 } from "./identity-1_8_to_1_9";
import {
  migrate_character_1_9_to_1_10,
  migrate_settings_1_9_to_1_10,
} from "./identity-1_9_to_1_10";
import {
  migrate_character_1_10_to_1_11,
  migrate_settings_1_10_to_1_11,
} from "./identity-1_10_to_1_11";

export type { MigrationStep };
export {
  migrate_1_0_to_1_1,
  migrate_1_1_to_1_2,
  migrate_1_2_to_1_3,
  migrate_1_3_to_1_4,
  migrate_1_4_to_1_5,
  migrate_1_5_to_1_6,
  migrate_1_6_to_1_7,
  migrate_1_7_to_1_8,
  migrate_1_8_to_1_9,
  migrate_1_9_to_1_10,
  migrate_1_10_to_1_11,
  migrate_character_1_1_to_1_2,
  migrate_character_1_2_to_1_3,
  migrate_character_1_3_to_1_4,
  migrate_character_1_4_to_1_5,
  migrate_character_1_5_to_1_6,
  migrate_character_1_6_to_1_7,
  migrate_character_1_7_to_1_8,
  migrate_character_1_8_to_1_9,
  migrate_character_1_9_to_1_10,
  migrate_character_1_10_to_1_11,
  migrate_settings_1_1_to_1_2,
  migrate_settings_1_2_to_1_3,
  migrate_settings_1_3_to_1_4,
  migrate_settings_1_4_to_1_5,
  migrate_settings_1_5_to_1_6,
  migrate_settings_1_6_to_1_7,
  migrate_settings_1_7_to_1_8,
  migrate_settings_1_8_to_1_9,
  migrate_settings_1_9_to_1_10,
  migrate_settings_1_10_to_1_11,
};

/** The build's current save version (§4 `saveVersion`; S6.1 format `12-save.md`; §16.2). */
export const SAVE_VERSION: SaveVersion = "1.11";

/** One chain entry — the §6.3 sketch shape `{ from, to, step }` (`12-save.md`). */
export interface MigrationChainEntry {
  readonly from: string;
  readonly to: string;
  readonly step: MigrationStep;
}

/**
 * The profile chain (`12-save.md` §6.3, §16.2). One version per step (§6.3.4), listed exactly
 * once. Extending it: a new step file plus one entry here, and one entry in each of the other
 * chains.
 */
export const PROFILE_CHAIN: readonly MigrationChainEntry[] = [
  { from: "1.0", to: "1.1", step: migrate_1_0_to_1_1 },
  { from: "1.1", to: "1.2", step: migrate_1_1_to_1_2 },
  { from: "1.2", to: "1.3", step: migrate_1_2_to_1_3 },
  { from: "1.3", to: "1.4", step: migrate_1_3_to_1_4 },
  { from: "1.4", to: "1.5", step: migrate_1_4_to_1_5 },
  { from: "1.5", to: "1.6", step: migrate_1_5_to_1_6 },
  { from: "1.6", to: "1.7", step: migrate_1_6_to_1_7 },
  { from: "1.7", to: "1.8", step: migrate_1_7_to_1_8 },
  { from: "1.8", to: "1.9", step: migrate_1_8_to_1_9 },
  { from: "1.9", to: "1.10", step: migrate_1_9_to_1_10 },
  { from: "1.10", to: "1.11", step: migrate_1_10_to_1_11 },
];

/** The settings chain (§16.2): starts at `"1.1"`; every later boundary is an identity step. */
export const SETTINGS_CHAIN: readonly MigrationChainEntry[] = [
  { from: "1.1", to: "1.2", step: migrate_settings_1_1_to_1_2 },
  { from: "1.2", to: "1.3", step: migrate_settings_1_2_to_1_3 },
  { from: "1.3", to: "1.4", step: migrate_settings_1_3_to_1_4 },
  { from: "1.4", to: "1.5", step: migrate_settings_1_4_to_1_5 },
  { from: "1.5", to: "1.6", step: migrate_settings_1_5_to_1_6 },
  { from: "1.6", to: "1.7", step: migrate_settings_1_6_to_1_7 },
  { from: "1.7", to: "1.8", step: migrate_settings_1_7_to_1_8 },
  { from: "1.8", to: "1.9", step: migrate_settings_1_8_to_1_9 },
  { from: "1.9", to: "1.10", step: migrate_settings_1_9_to_1_10 },
  { from: "1.10", to: "1.11", step: migrate_settings_1_10_to_1_11 },
];

/** The character chain (§16.2): starts at `"1.1"`; every later boundary is an identity step. */
export const CHARACTER_CHAIN: readonly MigrationChainEntry[] = [
  { from: "1.1", to: "1.2", step: migrate_character_1_1_to_1_2 },
  { from: "1.2", to: "1.3", step: migrate_character_1_2_to_1_3 },
  { from: "1.3", to: "1.4", step: migrate_character_1_3_to_1_4 },
  { from: "1.4", to: "1.5", step: migrate_character_1_4_to_1_5 },
  { from: "1.5", to: "1.6", step: migrate_character_1_5_to_1_6 },
  { from: "1.6", to: "1.7", step: migrate_character_1_6_to_1_7 },
  { from: "1.7", to: "1.8", step: migrate_character_1_7_to_1_8 },
  { from: "1.8", to: "1.9", step: migrate_character_1_8_to_1_9 },
  { from: "1.9", to: "1.10", step: migrate_character_1_9_to_1_10 },
  { from: "1.10", to: "1.11", step: migrate_character_1_10_to_1_11 },
];

/** The history chain (§17): starts at `"1.7"`, the version the history record first shipped at. */
export const HISTORY_CHAIN: readonly MigrationChainEntry[] = [];

/* ------------------------------------------------------------------ *
 * §6.1 comparison rule                                                *
 * ------------------------------------------------------------------ */

const MAJOR_MINOR = /^\d+\.\d+$/;

/** A parsed `major.minor` pair (S6.1.1, `12-save.md`). */
export interface ParsedSaveVersion {
  readonly major: number;
  readonly minor: number;
}

/** Parse a `major.minor` string, or `null` when it is not one. */
export function parseSaveVersion(value: string): ParsedSaveVersion | null {
  if (!MAJOR_MINOR.test(value)) return null;
  const [major, minor] = value.split(".");
  return { major: Number(major), minor: Number(minor) };
}

/**
 * §6.1's comparison rule, verbatim (`12-save.md`): "Two `major.minor`
 * strings compare as: majors first, then minors, numerically. A `major`
 * difference is breaking (a migration step is required, §6.3). A `minor`
 * difference is additive". Returns negative/0/positive. Loud on malformed
 * input: envelope parse gates the format (§6.1, F2 before any
 * comparison), so reaching this with garbage is a programming error — the
 * loud side of the §7.4 split, like `constructEnvelope`.
 */
export function compareSaveVersions(a: string, b: string): number {
  const pa = parseSaveVersion(a);
  const pb = parseSaveVersion(b);
  if (pa === null || pb === null) {
    throw new Error(
      `compareSaveVersions: not major.minor: ${JSON.stringify(pa === null ? a : b)} (12-save.md §6.1)`,
    );
  }
  if (pa.major !== pb.major) return pa.major < pb.major ? -1 : 1;
  if (pa.minor !== pb.minor) return pa.minor < pb.minor ? -1 : 1;
  return 0;
}

/* ------------------------------------------------------------------ *
 * The plan the loader executes (§7.1 step 3–4, 12-save.md)       *
 * ------------------------------------------------------------------ */

/**
 * The result of planning a migration. Discriminated so the loader classifies
 * in one switch: `ok.steps` empty ⇒ the record is current (§6.3.5 zero steps)
 * and §6.8's "no write forced" follows from nothing having run;
 * `"newer-than-build"` ⇒ F4 refuse-and-don't-overwrite (the refusal
 * and quarantine are the loader's, not this module's); `"chain-gap"` ⇒ F5
 * refuse-and-quarantine material; `"invalid-version"` guards direct
 * callers (a malformed `saveVersion` should already have failed the envelope
 * parse as F2).
 */
export type MigrationPlan =
  | { readonly ok: true; readonly steps: readonly MigrationChainEntry[] }
  | {
      readonly ok: false;
      readonly reason: "newer-than-build";
      readonly saveVersion: string;
      readonly buildVersion: string;
    }
  | {
      readonly ok: false;
      readonly reason: "chain-gap";
      readonly from: string;
      readonly buildVersion: string;
    }
  | { readonly ok: false; readonly reason: "invalid-version"; readonly value: string };

/**
 * Plan the walk over `chain` (one record kind's, §16.2) from `from` (a record's
 * `saveVersion`) to `to` (the build's, normally `SAVE_VERSION`). Steps are returned in execution order;
 * running them end to end moves the record current (§6.3.4: "a multi-version
 * upgrade is the chain run end to end", `12-save.md`). A visited set
 * makes the walk terminate even against a malformed chain entry; an entry
 * that would land numerically above the target is reported as a gap, not
 * run past.
 */
export function planSteps(
  from: string,
  to: string,
  chain: readonly MigrationChainEntry[],
): MigrationPlan {
  const target = parseSaveVersion(to);
  if (target === null) return { ok: false, reason: "invalid-version", value: to };
  const source = parseSaveVersion(from);
  if (source === null) return { ok: false, reason: "invalid-version", value: from };

  const cmp = compareSaveVersions(from, to);
  if (cmp > 0) {
    return { ok: false, reason: "newer-than-build", saveVersion: from, buildVersion: to };
  }
  if (cmp === 0) return { ok: true, steps: [] };

  const steps: MigrationChainEntry[] = [];
  const visited = new Set<string>([from]);
  let current = from;
  while (compareSaveVersions(current, to) < 0) {
    const entry = chain.find((candidate) => candidate.from === current);
    if (entry === undefined) {
      return { ok: false, reason: "chain-gap", from: current, buildVersion: to };
    }
    steps.push(entry);
    current = entry.to;
    if (visited.has(current)) {
      return { ok: false, reason: "chain-gap", from: current, buildVersion: to };
    }
    visited.add(current);
  }
  if (compareSaveVersions(current, to) !== 0) {
    return { ok: false, reason: "chain-gap", from: current, buildVersion: to };
  }
  return { ok: true, steps };
}

/**
 * Run a planned chain over one envelope in memory (§6.4: "the chain runs from
 * the record's version to current, step by step, in memory", `12-save.md`).
 * The convenience exists so the walk order lives HERE with the chain, not at
 * each caller; policy stays outside — "A failed migration writes nothing"
 * F4/F5 classification and quarantine are the loader's (§7.1,
 * §7.3), and a step that THROWS propagates: catching and routing it to F5 is
 * the loader's §6.4 duty, so `runChain` deliberately does not swallow.
 */
export function runChain(
  envelope: SaveEnvelope<unknown>,
  plan: MigrationPlan,
):
  | { ok: true; envelope: SaveEnvelope<unknown>; stepsRun: number }
  | Exclude<MigrationPlan, { ok: true }> {
  if (!plan.ok) return plan;
  let current = envelope;
  for (const entry of plan.steps) {
    current = entry.step(current);
  }
  return { ok: true, envelope: current, stepsRun: plan.steps.length };
}
