/**
 * `content/registry/validate-meta` — the load-time validators for unlocks (`11` §5.16,
 * `R-15.7`, `R-15.11`).
 * Every failure names the content file, the field and the rule ID (`AGENTS.md` §4).
 * Pure: records in, issues out.
 */

import type { CharacterDef } from "@/content/creatures";
import type { UnlockDef, UnlockTrigger } from "@/content/meta/types";
import type { ContentIssue, ValidationReport } from "./validate";

const issue = (file: string, field: string, ruleId: string, message: string): ContentIssue => ({
  file,
  field,
  ruleId,
  message,
});

/** What the unlock validator resolves ids against. */
export interface UnlockContext {
  readonly creatures: readonly CharacterDef[];
  readonly bossIds: ReadonlySet<string>;
  readonly runModes: readonly string[];
}

/** `R-15.7` — the one starter creature. */
const STARTER_CREATURE_ID = "emberling";

interface TriggerFinding {
  readonly field: string;
  readonly ruleId: string;
  readonly message: string;
}

/**
 * The MVP trigger kinds (`05` §10.2), each with its own check. A kind absent from this table
 * is not shipped (`R-15.11`). Keyed lookup, never a branch on the kind (`AGENTS.md` §3).
 */
const TRIGGER_CHECKS: Readonly<
  Record<
    string,
    | ((t: UnlockTrigger, def: UnlockDef, ctx: UnlockContext) => TriggerFinding | undefined)
    | undefined
  >
> = {
  starter: (_t, def) =>
    def.creatureId === STARTER_CREATURE_ID
      ? undefined
      : {
          field: "trigger.kind",
          ruleId: "R-15.7",
          message: `only "${STARTER_CREATURE_ID}" is a starter`,
        },
  bossDefeat: (t, _def, ctx) => {
    const bossId = (t as { bossId: string }).bossId;
    return ctx.bossIds.has(bossId)
      ? undefined
      : { field: "trigger.bossId", ruleId: "R-15.7", message: `no boss record "${bossId}"` };
  },
  stageCompletion: (t, _def, ctx) => {
    const mode = (t as { mode: string }).mode;
    return ctx.runModes.includes(mode)
      ? undefined
      : { field: "trigger.mode", ruleId: "R-15.7", message: `"${mode}" is not a run mode` };
  },
};

/** The `R-15.7` table key of a trigger: its kind plus the boss or mode it names. */
const TRIGGER_KEYS: Readonly<Record<string, ((t: UnlockTrigger) => string) | undefined>> = {
  bossDefeat: (t) => `bossDefeat:${(t as { bossId: string }).bossId}`,
  stageCompletion: (t) => `stageCompletion:${(t as { mode: string }).mode}`,
};

/** Validate one unlock record against `R-15.7`, `R-15.11` and `11` §5.16. */
export function validateUnlock(
  def: UnlockDef,
  file: string,
  ctx: UnlockContext,
): readonly ContentIssue[] {
  const issues: ContentIssue[] = [];
  const at = (field: string): string => `${def.id}.${field}`;
  const creature = ctx.creatures.find((c) => c.id === def.creatureId);

  if (creature === undefined) {
    issues.push(issue(file, at("creatureId"), "R-15.7", `no creature record "${def.creatureId}"`));
  } else if (creature.unlockRequirementId !== def.id) {
    issues.push(
      issue(
        file,
        at("id"),
        "R-15.7",
        `"${def.creatureId}" names unlock "${creature.unlockRequirementId}"`,
      ),
    );
  }
  const t = def.trigger;
  const check = TRIGGER_CHECKS[t.kind];
  if (check === undefined) {
    issues.push(
      issue(
        file,
        at("trigger.kind"),
        "R-15.11",
        `a "${t.kind}" trigger is not shipped in the MVP; unlocks are earned, never bought`,
      ),
    );
  } else {
    const found = check(t, def, ctx);
    if (found !== undefined) issues.push(issue(file, at(found.field), found.ruleId, found.message));
  }
  if (def.requirementText.trim() === "") {
    issues.push(issue(file, at("requirementText"), "R-15.7", "requirementText must not be empty"));
  }
  return issues;
}

/** The `R-15.7` table: creature → trigger kind (and boss or mode). */
const R_15_7: Readonly<Record<string, string>> = {
  emberling: "starter",
  aquafin: "bossDefeat:guardian_rootbeast",
  thornback: "stageCompletion:classic",
};

function triggerKey(def: UnlockDef): string {
  return TRIGGER_KEYS[def.trigger.kind]?.(def.trigger) ?? def.trigger.kind;
}

/** Validate the unlock catalogue: one record per creature, equal to the `R-15.7` table. */
export function validateUnlockCatalog(
  entries: readonly { readonly file: string; readonly def: UnlockDef }[],
  ctx: UnlockContext,
): ValidationReport {
  const issues: ContentIssue[] = [];
  const seen = new Set<string>();
  for (const { file, def } of entries) {
    if (seen.has(def.creatureId)) {
      issues.push(
        issue(file, `${def.id}.creatureId`, "R-15.7", `two unlocks for "${def.creatureId}"`),
      );
    }
    seen.add(def.creatureId);
    const expected = R_15_7[def.creatureId];
    if (expected !== undefined && expected !== triggerKey(def)) {
      issues.push(issue(file, `${def.id}.trigger`, "R-15.7", `R-15.7 requires "${expected}"`));
    }
    issues.push(...validateUnlock(def, file, ctx));
  }
  for (const creature of ctx.creatures) {
    if (!seen.has(creature.id)) {
      issues.push(
        issue(
          "content/meta/index.ts",
          `${creature.id}.unlock`,
          "R-15.7",
          `no unlock record for "${creature.id}"`,
        ),
      );
    }
  }
  return { issues, ok: issues.length === 0 };
}
