/**
 * `content/registry/validate-creature` — the load-time validator for creature records
 * (`11` §5.1, `R-15.8`). Every failure names the content file, the field and the rule ID
 * (`AGENTS.md` §4). Pure: records in, issues out.
 */

import { classById } from "@/content/classes";
import type { CharacterDef } from "@/content/creatures";
import { CREATURE_STAT_MULT_MAX } from "@/content/creatures";
import { SYNERGY_TAGS } from "@/content/keys";
import { PLAYER_BASE_HEALTH } from "@/content/player";
import type { ContentIssue, ContentResolver, ValidationReport } from "./validate";

const KNOWN_TAGS: ReadonlySet<string> = new Set(SYNERGY_TAGS);

function issue(file: string, field: string, ruleId: string, message: string): ContentIssue {
  return { file, field, ruleId, message };
}

/** Validate one creature record against `R-15.8`, `R-15.7` and `11` §5.1's `Must resolve`. */
export function validateCreature(
  def: CharacterDef,
  file: string,
  resolver: ContentResolver,
): readonly ContentIssue[] {
  const issues: ContentIssue[] = [];
  const at = (field: string): string => `${def.id}.${field}`;

  if (!(def.baseMaxHealth > 0) || !Number.isFinite(def.baseMaxHealth)) {
    issues.push(
      issue(file, at("baseMaxHealth"), "R-15.8", "base max health must be a positive number"),
    );
  } else if (def.baseMaxHealth / PLAYER_BASE_HEALTH > CREATURE_STAT_MULT_MAX) {
    issues.push(
      issue(
        file,
        at("baseMaxHealth"),
        "R-15.8",
        `max health is ${def.baseMaxHealth / PLAYER_BASE_HEALTH}x the reference, above CREATURE_STAT_MULT_MAX`,
      ),
    );
  }

  if (!(def.baseMoveSpeedMult > 0) || !Number.isFinite(def.baseMoveSpeedMult)) {
    issues.push(
      issue(file, at("baseMoveSpeedMult"), "R-15.8", "move speed multiplier must be positive"),
    );
  } else if (def.baseMoveSpeedMult > CREATURE_STAT_MULT_MAX) {
    issues.push(
      issue(
        file,
        at("baseMoveSpeedMult"),
        "R-15.8",
        `move speed is ${def.baseMoveSpeedMult}x the reference, above CREATURE_STAT_MULT_MAX`,
      ),
    );
  }

  def.statModifiers.forEach((mod, i) => {
    const field = at(`statModifiers[${i}]`);
    if (!Number.isFinite(mod.value)) {
      issues.push(issue(file, field, "R-15.8", "modifier value must be finite"));
    } else if (mod.mode === "pct" && 1 + mod.value > CREATURE_STAT_MULT_MAX) {
      issues.push(
        issue(
          file,
          field,
          "R-15.8",
          `a ${mod.value} fraction on ${mod.stat} is ${1 + mod.value}x, above CREATURE_STAT_MULT_MAX`,
        ),
      );
    }
  });

  // R-20.1, R-20.6: the record names one class and starts on that class's basic attack.
  const playedClass = classById(def.classId);
  if (playedClass === undefined) {
    issues.push(issue(file, at("classId"), "R-20.1", `no class record "${def.classId}"`));
  } else if (def.startingAbilityId !== playedClass.basicAttackId) {
    issues.push(
      issue(
        file,
        at("startingAbilityId"),
        "R-20.6",
        `the ${playedClass.id}'s starting ability must be its basic attack "${playedClass.basicAttackId}"`,
      ),
    );
  }

  if (!resolver.hasAbility(def.startingAbilityId)) {
    issues.push(
      issue(file, at("startingAbilityId"), "R-5.2", `no ability record "${def.startingAbilityId}"`),
    );
  }
  const ultimate = resolver.ability(def.ultimateId);
  if (ultimate === undefined) {
    issues.push(issue(file, at("ultimateId"), "R-5.1", `no ability record "${def.ultimateId}"`));
  } else if (!ultimate.isUltimate) {
    issues.push(issue(file, at("ultimateId"), "R-5.1", `"${def.ultimateId}" is not an ultimate`));
  }

  if (def.passiveTraitId !== null && !resolver.hasUpgrade(def.passiveTraitId)) {
    issues.push(
      issue(file, at("passiveTraitId"), "R-15.8", `no upgrade record "${def.passiveTraitId}"`),
    );
  }

  def.tags.forEach((tag, i) => {
    if (!KNOWN_TAGS.has(tag)) {
      issues.push(issue(file, at(`tags[${i}]`), "R-10.13", `"${tag}" is not a synergy tag`));
    }
  });

  if (def.unlockRequirementId === "") {
    issues.push(issue(file, at("unlockRequirementId"), "R-15.7", "an unlock id is required"));
  }
  return issues;
}

/** Validate a creature catalogue, pairing each record with its file, and flag duplicate ids. */
export function validateCreatureCatalog(
  entries: readonly { readonly file: string; readonly def: CharacterDef }[],
  resolver: ContentResolver,
): ValidationReport {
  const issues: ContentIssue[] = [];
  const seen = new Set<string>();
  const classes = new Set<string>();
  for (const { file, def } of entries) {
    // R-20.1: each class is played by exactly one creature.
    if (classes.has(def.classId)) {
      issues.push(
        issue(file, `${def.id}.classId`, "R-20.1", `class "${def.classId}" already has a creature`),
      );
    }
    classes.add(def.classId);
    if (seen.has(def.id)) {
      issues.push(issue(file, `${def.id}.id`, "R-15.7", `duplicate creature id "${def.id}"`));
    }
    seen.add(def.id);
    issues.push(...validateCreature(def, file, resolver));
  }
  return { issues, ok: issues.length === 0 };
}
