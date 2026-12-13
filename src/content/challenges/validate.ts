/**
 * `content/challenges/validate` — the load-time Challenge catalogue validator (R-1.17–R-1.19,
 * `AGENTS.md` §4: data is validated at load, then trusted). L1.
 *
 * Every failure names the content file, the field and the rule ID it violates, and all of a
 * load's failures are returned together. Pure: callable from a test with no world.
 */

import { PLAYER_MAX_SPEED_MPS } from "@/content/player";
import type { ChallengeDef, ChallengeModifierDef } from "./types";

/** One content-validation failure: file, field, rule ID and a message. */
export interface ChallengeContentIssue {
  readonly file: string;
  readonly field: string;
  readonly ruleId: string;
  readonly message: string;
}

/** An authored record paired with the file it came from, for diagnostics. */
export interface ModifierSource {
  readonly file: string;
  readonly def: ChallengeModifierDef;
}

/** An authored record paired with the file it came from, for diagnostics. */
export interface ChallengeSource {
  readonly file: string;
  readonly def: ChallengeDef;
}

/** The effect fields in the fixed order the checks walk (never object-key order). */
const EFFECT_FIELDS = [
  "healingMult",
  "playerMaxHealthMult",
  "enemyRenderScale",
  "orbFleeSpeedMps",
  "orbFleeRadiusMult",
  "enemyDamageMult",
  "spawnRateMult",
] as const;

/** R-1.20 — the multipliers that must be > 0: 0 would leave the player unhurtable or spawn nothing. */
const POSITIVE_EFFECT_FIELDS: readonly string[] = ["enemyDamageMult", "spawnRateMult"];

function textIssues(
  file: string,
  def: {
    readonly [
      K in "id" | "displayName" | "description" | "nameZhHant" | "descriptionZhHant"
    ]: string;
  },
  out: ChallengeContentIssue[],
): void {
  const fields = ["id", "displayName", "description", "nameZhHant", "descriptionZhHant"] as const;
  for (let i = 0; i < fields.length; i += 1) {
    const field = fields[i]!;
    if (def[field].length === 0) {
      out.push({ file, field, ruleId: "R-1.17", message: `${field} is empty` });
    }
  }
}

/** Validate the modifiers and the challenges together; `[]` when the catalogue is clean. */
export function validateChallengeCatalog(
  modifiers: readonly ModifierSource[],
  challenges: readonly ChallengeSource[],
): ChallengeContentIssue[] {
  const out: ChallengeContentIssue[] = [];
  const modifierIds: string[] = [];
  for (let i = 0; i < modifiers.length; i += 1) {
    const { file, def } = modifiers[i]!;
    textIssues(file, def, out);
    if (modifierIds.includes(def.id)) {
      out.push({
        file,
        field: "id",
        ruleId: "R-1.17",
        message: `duplicate modifier id "${def.id}"`,
      });
    }
    modifierIds.push(def.id);
    let setCount = 0;
    for (let f = 0; f < EFFECT_FIELDS.length; f += 1) {
      const field = EFFECT_FIELDS[f]!;
      const value = def.effects[field];
      if (value === undefined) continue;
      setCount += 1;
      if (POSITIVE_EFFECT_FIELDS.includes(field)) {
        if (!(Number.isFinite(value) && value > 0)) {
          out.push({
            file,
            field: `effects.${field}`,
            ruleId: "R-1.20",
            message: `must be a finite number > 0, got ${value}`,
          });
        }
      } else if (!Number.isFinite(value) || value < 0) {
        out.push({
          file,
          field: `effects.${field}`,
          ruleId: "R-1.18",
          message: `must be a finite number ≥ 0, got ${value}`,
        });
      }
    }
    if (setCount === 0) {
      out.push({ file, field: "effects", ruleId: "R-1.17", message: "sets no effect field" });
    }
    const flee = def.effects.orbFleeSpeedMps;
    const band = def.effects.orbFleeRadiusMult;
    if (flee !== undefined || band !== undefined) {
      if (flee === undefined || !(flee > 0 && flee < PLAYER_MAX_SPEED_MPS)) {
        out.push({
          file,
          field: "effects.orbFleeSpeedMps",
          ruleId: "R-1.19",
          message: `must be > 0 and below PLAYER_MAX_SPEED_MPS (R-3.1) so a gem can be caught, got ${flee}`,
        });
      }
      if (band === undefined || !(band > 1)) {
        out.push({
          file,
          field: "effects.orbFleeRadiusMult",
          ruleId: "R-1.19",
          message: `must be > 1 so the flee band lies outside the pickup radius, got ${band}`,
        });
      }
    }
  }

  const challengeIds: string[] = [];
  for (let i = 0; i < challenges.length; i += 1) {
    const { file, def } = challenges[i]!;
    textIssues(file, def, out);
    if (challengeIds.includes(def.id)) {
      out.push({
        file,
        field: "id",
        ruleId: "R-1.17",
        message: `duplicate challenge id "${def.id}"`,
      });
    }
    challengeIds.push(def.id);
    const reward = def.rewardMult;
    if (reward !== undefined && !(Number.isFinite(reward) && reward > 0)) {
      out.push({
        file,
        field: "rewardMult",
        ruleId: "R-1.21",
        message: `must be a finite number > 0, got ${reward}`,
      });
    }
    const sigils = def.victorySigils;
    if (sigils !== undefined && !(Number.isInteger(sigils) && sigils >= 0)) {
      out.push({
        file,
        field: "victorySigils",
        ruleId: "R-1.21",
        message: `must be a whole number ≥ 0, got ${sigils}`,
      });
    }
    const seals = def.hardenedSeals;
    if (seals !== undefined && !(Number.isInteger(seals) && seals >= 0)) {
      out.push({
        file,
        field: "hardenedSeals",
        ruleId: "R-23.37",
        message: `must be a whole number ≥ 0, got ${seals}`,
      });
    }
    const forced = def.forcedDifficulty;
    if (forced !== undefined && !(["Easy", "Normal", "Hard"] as unknown[]).includes(forced)) {
      out.push({
        file,
        field: "forcedDifficulty",
        ruleId: "R-23.38",
        message: `must be Easy, Normal or Hard, got ${String(forced)}`,
      });
    }
    if (def.modifiers.length === 0) {
      out.push({ file, field: "modifiers", ruleId: "R-1.17", message: "lists no modifier" });
    }
    for (let m = 0; m < def.modifiers.length; m += 1) {
      const id = def.modifiers[m]!;
      if (!modifierIds.includes(id)) {
        out.push({
          file,
          field: `modifiers[${m}]`,
          ruleId: "R-1.17",
          message: `"${id}" is not a registered modifier`,
        });
      }
      if (def.modifiers.indexOf(id) !== m) {
        out.push({
          file,
          field: `modifiers[${m}]`,
          ruleId: "R-1.17",
          message: `"${id}" is listed twice`,
        });
      }
    }
  }
  return out;
}

/** Throw on the first load with any issue, naming every issue. */
export function assertValidChallengeCatalog(
  modifiers: readonly ModifierSource[],
  challenges: readonly ChallengeSource[],
): void {
  const issues = validateChallengeCatalog(modifiers, challenges);
  if (issues.length === 0) return;
  throw new Error(
    "challenge content invalid:\n" +
      issues
        .map((issue) => `  ${issue.file} ${issue.field} (${issue.ruleId}): ${issue.message}`)
        .join("\n"),
  );
}
