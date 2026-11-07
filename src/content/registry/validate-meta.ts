/**
 * `content/registry/validate-meta` — the load-time validators for permanent upgrades
 * (`11` §5.15, `R-15.5`, `R-15.9`, `R-15.13`) and unlocks (`11` §5.16, `R-15.7`, `R-15.11`).
 * Every failure names the content file, the field and the rule ID (`AGENTS.md` §4).
 * Pure: records in, issues out.
 */

import type { CharacterDef } from "@/content/creatures";
import { META_STAT_MULT_CAP, META_UPGRADE_LEVEL_MAX } from "@/content/meta/constants";
import type { MetaUpgradeDef, UnlockDef } from "@/content/meta/types";
import type { MetaStatKey, MetaUpgradeId } from "@/core/contracts";
import type { ContentIssue, ValidationReport } from "./validate";

const issue = (file: string, field: string, ruleId: string, message: string): ContentIssue => ({
  file,
  field,
  ruleId,
  message,
});

interface UpgradeRow {
  readonly stat: MetaStatKey;
  readonly effectPerLevel: number;
  readonly costBase: number;
}

/** `R-15.5` / `R-15.13` — the rulebook's table: each id's stat, per-level effect and cost base. */
const R_15_5: Readonly<Record<MetaUpgradeId, UpgradeRow>> = {
  vitality: { stat: "maxHealthPct", effectPerLevel: 0.04, costBase: 50 },
  power: { stat: "damagePct", effectPerLevel: 0.03, costBase: 50 },
  agility: { stat: "moveSpeedPct", effectPerLevel: 0.02, costBase: 50 },
  precision: { stat: "critChance", effectPerLevel: 0.015, costBase: 60 },
  recovery: { stat: "healingEffectivenessPct", effectPerLevel: 0.05, costBase: 40 },
};
const UPGRADE_IDS: readonly string[] = Object.keys(R_15_5);
const META_STAT_KEYS: ReadonlySet<string> = new Set(Object.values(R_15_5).map((r) => r.stat));

/** `R-15.5` — the Essence price of `level → level + 1` for a record. */
export function metaUpgradeCost(def: Pick<MetaUpgradeDef, "costBase">, level: number): number {
  return def.costBase * (level + 1);
}

/** Validate one permanent-upgrade record against `R-15.5`, `R-15.9` and `R-15.13`. */
export function validateMetaUpgrade(def: MetaUpgradeDef, file: string): readonly ContentIssue[] {
  const issues: ContentIssue[] = [];
  const at = (field: string): string => `${def.id}.${field}`;
  const row = (R_15_5 as Readonly<Record<string, UpgradeRow | undefined>>)[def.id];

  if (def.levelMax !== META_UPGRADE_LEVEL_MAX) {
    issues.push(
      issue(file, at("levelMax"), "R-15.5", "levelMax must equal META_UPGRADE_LEVEL_MAX"),
    );
  }
  if (!META_STAT_KEYS.has(def.stat)) {
    issues.push(issue(file, at("stat"), "R-15.13", `"${def.stat}" is not a meta stat key`));
  }
  if (!Number.isFinite(def.effectPerLevel) || !(def.effectPerLevel > 0)) {
    issues.push(
      issue(file, at("effectPerLevel"), "R-15.5", "effectPerLevel must be a positive fraction"),
    );
  } else if (def.effectPerLevel > META_STAT_MULT_CAP - 1) {
    issues.push(
      issue(
        file,
        at("effectPerLevel"),
        "R-15.9",
        "one level alone exceeds the META_STAT_MULT_CAP clamp, so the clamp could never be consistent",
      ),
    );
  }
  if (!Number.isInteger(def.costBase) || !(def.costBase > 0)) {
    issues.push(issue(file, at("costBase"), "R-15.5", "costBase must be a positive integer"));
  } else {
    for (let level = 1; level < META_UPGRADE_LEVEL_MAX; level++) {
      if (!(metaUpgradeCost(def, level) > metaUpgradeCost(def, level - 1))) {
        issues.push(
          issue(file, at("costBase"), "R-15.5", `cost ladder does not ascend at level ${level}`),
        );
        break;
      }
    }
  }
  if (row !== undefined) {
    if (def.stat !== row.stat) {
      issues.push(issue(file, at("stat"), "R-15.13", `"${def.id}" must feed "${row.stat}"`));
    }
    if (def.effectPerLevel !== row.effectPerLevel) {
      issues.push(
        issue(
          file,
          at("effectPerLevel"),
          "R-15.5",
          `effect per level must be ${row.effectPerLevel}`,
        ),
      );
    }
    for (let level = 0; level < META_UPGRADE_LEVEL_MAX; level++) {
      const expected = row.costBase * (level + 1);
      if (metaUpgradeCost(def, level) !== expected) {
        issues.push(
          issue(
            file,
            at("costBase"),
            "R-15.5",
            `price at level ${level} is ${metaUpgradeCost(def, level)}, R-15.5 gives ${expected}`,
          ),
        );
        break;
      }
    }
  }
  if ("prerequisites" in def) {
    issues.push(
      issue(file, at("prerequisites"), "R-15.5", "permanent upgrades have no prerequisites"),
    );
  }
  return issues;
}

/** Validate the permanent-upgrade catalogue: exactly the five ids of `R-15.5`, once each. */
export function validateMetaUpgradeCatalog(
  entries: readonly { readonly file: string; readonly def: MetaUpgradeDef }[],
): ValidationReport {
  const issues: ContentIssue[] = [];
  const seen = new Set<string>();
  for (const { file, def } of entries) {
    if (seen.has(def.id)) {
      issues.push(issue(file, `${def.id}.id`, "R-15.5", `duplicate upgrade id "${def.id}"`));
    } else if (!UPGRADE_IDS.includes(def.id)) {
      issues.push(
        issue(file, `${def.id}.id`, "R-15.5", `"${def.id}" is not one of the five save keys`),
      );
    }
    seen.add(def.id);
    issues.push(...validateMetaUpgrade(def, file));
  }
  for (const id of UPGRADE_IDS) {
    if (!seen.has(id)) {
      issues.push(
        issue("content/meta/index.ts", `${id}.id`, "R-15.5", `no record for upgrade "${id}"`),
      );
    }
  }
  return { issues, ok: issues.length === 0 };
}

/** What the unlock validator resolves ids against. */
export interface UnlockContext {
  readonly creatures: readonly CharacterDef[];
  readonly bossIds: ReadonlySet<string>;
  readonly runModes: readonly string[];
}

/** `R-15.7` — the one starter creature. */
const STARTER_CREATURE_ID = "emberling";
const MVP_TRIGGER_KINDS: readonly string[] = ["starter", "bossDefeat", "stageCompletion"];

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
  if (!MVP_TRIGGER_KINDS.includes(t.kind)) {
    issues.push(
      issue(
        file,
        at("trigger.kind"),
        "R-15.11",
        `a "${t.kind}" trigger is not shipped in the MVP; unlocks are earned, never bought`,
      ),
    );
  } else if (t.kind === "starter" && def.creatureId !== STARTER_CREATURE_ID) {
    issues.push(
      issue(file, at("trigger.kind"), "R-15.7", `only "${STARTER_CREATURE_ID}" is a starter`),
    );
  } else if (t.kind === "bossDefeat" && !ctx.bossIds.has(t.bossId)) {
    issues.push(issue(file, at("trigger.bossId"), "R-15.7", `no boss record "${t.bossId}"`));
  } else if (t.kind === "stageCompletion" && !ctx.runModes.includes(t.mode)) {
    issues.push(issue(file, at("trigger.mode"), "R-15.7", `"${t.mode}" is not a run mode`));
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
  const t = def.trigger;
  if (t.kind === "bossDefeat") return `${t.kind}:${t.bossId}`;
  if (t.kind === "stageCompletion") return `${t.kind}:${t.mode}`;
  return t.kind;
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
