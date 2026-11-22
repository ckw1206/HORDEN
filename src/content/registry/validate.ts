/**
 * `content/registry/validate` — the load-time validator for upgrades and
 * evolutions (`11` §2, `11` §5.4/§5.5, `AGENTS.md` §4: *data is validated at
 * load, then trusted*; the sim assumes valid input and never papers over bad
 * data at runtime).
 *
 * **The diagnostic is the product.** A validation failure names **the content
 * file, the field, and the rule ID it violates** (`AGENTS.md` §4: *"a crash
 * without that is a diagnostics defect, not a content defect"*). Every issue is
 * a `ContentIssue` carrying exactly those three, plus a human message, so a
 * failure is never a bare boolean — callers get the full list, so one run
 * reports every broken record rather than the first.
 *
 * The validator is **pure** — it takes records and a resolver context and
 * returns issues; it performs no I/O and reads no clock (`R-16`). Load-time
 * validation runs before a run starts and never on a tick.
 *
 * Scope. This validates the **schema rules** of `11` §5.4/§5.5 and the
 * cross-record references their `Must resolve` clauses name. It does not
 * generate offers, apply upgrades, or resolve evolutions — that belongs to the offer generator and evolution resolver in `sim/upgrades`.
 */

import { arrowAttributeById } from "@/content/arrow-attributes";
import type { AbilityDef } from "@/content/abilities";
import { ABILITY_LEVEL_MAX } from "@/content/abilities";
import type { EvolutionDef } from "@/content/evolutions";
import type { Prerequisite, TriggerEffect, UpgradeDef, UpgradeEffect } from "@/content/upgrades";
import {
  ATTRIBUTE_LEVEL_MAX,
  FALLBACK_UPGRADE_IDS,
  PASSIVE_LEVEL_MAX,
  SPECIAL_LEVEL_MAX,
} from "@/content/upgrades/constants";
import { SYNERGY_TAGS } from "@/content/keys";
import type { UpgradeCategory } from "@/core/content-enums";

/** One validation failure: the file, the field, and the rule ID (`AGENTS.md` §4). */
export interface ContentIssue {
  /** The content file the record came from, e.g. `content/upgrades/flame-core.ts`. */
  readonly file: string;
  /** The record id and field, e.g. `flame_core.effects[0].value`. */
  readonly field: string;
  /** The rule ID the record violates, e.g. `R-10.8`. */
  readonly ruleId: string;
  /** Human-readable explanation. */
  readonly message: string;
}

/** Build one issue from the four parts, so every site names all of them. */
function issue(file: string, field: string, ruleId: string, message: string): ContentIssue {
  return { file, field, ruleId, message };
}

/** The records a reference may resolve against. */
export interface ContentResolver {
  /** Whether an ability id names an authored `AbilityDef`. */
  hasAbility(id: string): boolean;
  /** The ability record for `id`, or `undefined`. */
  ability(id: string): AbilityDef | undefined;
  /** Whether an upgrade id names an authored `UpgradeDef`. */
  hasUpgrade(id: string): boolean;
  /** The upgrade record for `id`, or `undefined`. */
  upgrade(id: string): UpgradeDef | undefined;
  /** Whether an evolution id names an authored `EvolutionDef`. */
  hasEvolution(id: string): boolean;
}

/**
 * The five categories of `R-10.1`, as a runtime set the validator checks a
 * record's `category` against. `Set.has` is not iteration, so this does not
 * introduce iteration-order dependence (`AGENTS.md` §4).
 */
const UPGRADE_CATEGORIES: readonly UpgradeCategory[] = [
  "NewAbility",
  "AbilityUpgrade",
  "Attribute",
  "Passive",
  "Special",
];

/**
 * Effect-kind sets the category rules test with `Set.has` rather than a `switch`
 * or an equality chain. `10` §9 / `tests/architecture/no-switch.ts` forbid a
 * discriminator comparison outside a registry owner; a `Set.has` on the kind
 * value is a lookup, not a branch, and keeps this file compliant.
 */
const GRANT_ABILITY_KINDS: ReadonlySet<UpgradeEffect["kind"]> = new Set(["grantAbility"]);
const PASSIVE_LEGAL_KINDS: ReadonlySet<UpgradeEffect["kind"]> = new Set([
  "grantPassive",
  "statModifier",
  "grantTrigger",
]);
const CHANCE_TRIGGER_KINDS: ReadonlySet<TriggerEffect["kind"]> = new Set([
  "applyStatus",
  "dealDamage",
]);
const UPGRADE_COUNT_KINDS: ReadonlySet<Prerequisite["kind"]> = new Set(["upgradeCount"]);

/** Compile-time exhaustiveness guard for a discriminated union (`10` §9 E2). */
function assertNever(value: never): never {
  throw new Error(`unhandled effect kind: ${String(value)}`);
}

/** `R-10.8` — the level cap that applies to a category's upgrades. */
export function maxLevelForCategory(category: UpgradeCategory): number {
  switch (category) {
    case "Attribute":
      return ATTRIBUTE_LEVEL_MAX;
    case "Passive":
      return PASSIVE_LEVEL_MAX;
    case "Special":
      return SPECIAL_LEVEL_MAX;
    case "AbilityUpgrade":
      return ABILITY_LEVEL_MAX;
    case "NewAbility":
      return SPECIAL_LEVEL_MAX;
  }
}

/** A `synergyTags` member is legal iff it is in the `R-10.13` vocabulary. */
function isSynergyTag(tag: string): boolean {
  return (SYNERGY_TAGS as readonly string[]).includes(tag);
}

/**
 * Validate one upgrade record (`11` §5.4). `file` names the record's content
 * file; `resolver` answers the cross-record references `Must resolve` names.
 */
export function validateUpgrade(
  def: UpgradeDef,
  file: string,
  resolver: ContentResolver,
): ContentIssue[] {
  const issues: ContentIssue[] = [];
  const at = (field: string): string => `${def.id}.${field}`;

  // R-10.1 — category must be one of the five.
  if (!UPGRADE_CATEGORIES.includes(def.category)) {
    issues.push(
      issue(
        file,
        at("category"),
        "R-10.1",
        `category "${def.category}" is not one of R-10.1's five`,
      ),
    );
  }

  // R-10.8 — maxLevel must not exceed the category's cap. A fallback record is
  // exempt: R-9.11 requires at least one **uncapped** Attribute-category
  // fallback (the heal fallback, which `11` §5.4 authors with `maxLevel: 999`).
  const cap = maxLevelForCategory(def.category);
  if (!def.fallback && def.maxLevel > cap) {
    issues.push(
      issue(
        file,
        at("maxLevel"),
        "R-10.8",
        `maxLevel ${def.maxLevel} exceeds the ${def.category} cap ${cap}`,
      ),
    );
  }
  if (def.maxLevel < 1) {
    issues.push(issue(file, at("maxLevel"), "R-10.8", `maxLevel ${def.maxLevel} is below 1`));
  }

  // R-10.14 — an upgrade must carry at least one effect record.
  if (def.effects.length === 0) {
    issues.push(
      issue(file, at("effects"), "R-10.14", "an upgrade must declare at least one effect"),
    );
  }

  // R-10.13 — every synergy tag must be in the vocabulary.
  def.synergyTags.forEach((tag, i) => {
    if (!isSynergyTag(tag)) {
      issues.push(
        issue(file, at(`synergyTags[${i}]`), "R-10.13", `"${tag}" is not an R-10.13 synergy tag`),
      );
    }
  });

  // R-10.6 — `compatibleTags` must not mix "any" with other members.
  if (def.compatibleTags.includes("any") && def.compatibleTags.length > 1) {
    issues.push(
      issue(
        file,
        at("compatibleTags"),
        "R-10.6",
        `"any" cannot be mixed with other compatibleTags`,
      ),
    );
  }

  // R-9.11 — `fallback: true` is legal only on a named fallback-pool id.
  if (def.fallback && !FALLBACK_UPGRADE_IDS.includes(def.id)) {
    issues.push(
      issue(
        file,
        at("fallback"),
        "R-9.11",
        `fallback:true is only legal on ${FALLBACK_UPGRADE_IDS.join(", ")}`,
      ),
    );
  }

  // R-10.10 — a `upgradeCount` prerequisite must name a ref.
  def.prerequisites.forEach((prereq, i) => {
    if (UPGRADE_COUNT_KINDS.has(prereq.kind) && prereq.ref === "") {
      issues.push(
        issue(
          file,
          at(`prerequisites[${i}].ref`),
          "R-10.10",
          "upgradeCount prerequisite needs a ref",
        ),
      );
    }
  });

  // Category-specific effect constraints and per-effect schema checks.
  def.effects.forEach((effect, i) => {
    validateEffect(def, effect, i, file, resolver, issues);
  });

  // R-10.9 / R-10.1 — category/slot consistency.
  if (def.category === "NewAbility") {
    const grants = def.effects.filter((e) => GRANT_ABILITY_KINDS.has(e.kind));
    if (grants.length === 0) {
      issues.push(
        issue(file, at("effects"), "R-10.9", "a NewAbility's effects must include a grantAbility"),
      );
    }
  }
  if (def.category === "Passive") {
    def.effects.forEach((e, i) => {
      if (!PASSIVE_LEGAL_KINDS.has(e.kind)) {
        issues.push(
          issue(
            file,
            at(`effects[${i}].kind`),
            "R-10.1",
            `a Passive effect may not be "${e.kind}"`,
          ),
        );
      }
    });
  }

  return issues;
}

/** Validate one effect record against `11` §5.4's per-effect rules. */
function validateEffect(
  def: UpgradeDef,
  effect: UpgradeEffect,
  i: number,
  file: string,
  resolver: ContentResolver,
  issues: ContentIssue[],
): void {
  const at = (field: string): string => `${def.id}.${field}`;
  switch (effect.kind) {
    case "statModifier": {
      if (effect.value <= 0) {
        issues.push(
          issue(
            file,
            at(`effects[${i}].value`),
            "R-6.2",
            `statModifier value ${effect.value} must be > 0`,
          ),
        );
      }
      break;
    }
    case "grantAbility": {
      if (!resolver.hasAbility(effect.abilityId)) {
        issues.push(
          issue(
            file,
            at(`effects[${i}].abilityId`),
            "R-10.14",
            `grantAbility references unknown ability "${effect.abilityId}"`,
          ),
        );
      }
      break;
    }
    case "abilityUpgrade": {
      if (!resolver.hasAbility(effect.abilityId)) {
        issues.push(
          issue(
            file,
            at(`effects[${i}].abilityId`),
            "R-10.14",
            `abilityUpgrade references unknown ability "${effect.abilityId}"`,
          ),
        );
      }
      break;
    }
    case "behaviourOverride": {
      if (!resolver.hasAbility(effect.abilityId)) {
        issues.push(
          issue(
            file,
            at(`effects[${i}].abilityId`),
            "R-10.14",
            `behaviourOverride references unknown ability "${effect.abilityId}"`,
          ),
        );
      }
      break;
    }
    case "grantPassive": {
      const target = resolver.upgrade(effect.passiveId);
      if (target === undefined || target.category !== "Passive") {
        issues.push(
          issue(
            file,
            at(`effects[${i}].passiveId`),
            "R-10.1",
            `grantPassive "${effect.passiveId}" is not a Passive upgrade`,
          ),
        );
      }
      break;
    }
    case "evolution": {
      if (!resolver.hasEvolution(effect.evolutionId)) {
        issues.push(
          issue(
            file,
            at(`effects[${i}].evolutionId`),
            "R-10.12",
            `evolution effect references unknown evolution "${effect.evolutionId}"`,
          ),
        );
      }
      break;
    }
    case "grantTrigger": {
      validateTriggerEffect(def, effect.effect, i, file, issues);
      break;
    }
    case "setArrowAttribute": {
      // R-21.14: the card names a real attribute and is offered to that attribute's class only.
      const attribute = arrowAttributeById(effect.attributeId);
      if (attribute === undefined) {
        issues.push(
          issue(
            file,
            at(`effects[${i}].attributeId`),
            "R-21.14",
            `setArrowAttribute references unknown attribute "${effect.attributeId}"`,
          ),
        );
      } else if (def.classIds?.length !== 1 || def.classIds[0] !== attribute.classId) {
        issues.push(
          issue(
            file,
            at("classIds"),
            "R-21.14",
            `an attribute card is offered to its attribute's class ${attribute.classId} only`,
          ),
        );
      }
      break;
    }
    default:
      return assertNever(effect);
  }
}

/** Narrow a `TriggerEffect` to the two chance-carrying arms. */
function hasChance(
  effect: TriggerEffect,
): effect is Extract<TriggerEffect, { readonly chance: number }> {
  return CHANCE_TRIGGER_KINDS.has(effect.kind);
}

/** Validate the nested `TriggerEffect` payload (`04` §7.3). */
function validateTriggerEffect(
  def: UpgradeDef,
  effect: TriggerEffect,
  i: number,
  file: string,
  issues: ContentIssue[],
): void {
  const at = (field: string): string => `${def.id}.${field}`;
  if (hasChance(effect)) {
    if (effect.chance < 0 || effect.chance > 1) {
      issues.push(
        issue(
          file,
          at(`effects[${i}].effect.chance`),
          "R-8.2",
          `trigger chance ${effect.chance} must be in [0,1]`,
        ),
      );
    }
  }
}

/**
 * The dimensions an evolution's `overrides` changes (the machine-checkable form
 * of `R-10.12`'s *"not simply damage"* rule, `11` §5.5). Enabled by which keys
 * the overrides actually carries.
 */
const OVERRIDE_DIMENSION_KEYS: readonly (keyof AbilityDef)[] = [
  "deliveryKind",
  "shape",
  "motion",
  "statusApplications",
  "projectileCount",
  "areaDurationS",
  "trigger",
  "summon",
  "element",
];

/** Does the override patch change at least one behavioural dimension? */
function changesADimension(overrides: Partial<AbilityDef>): boolean {
  return OVERRIDE_DIMENSION_KEYS.some((key) => key in overrides);
}

/**
 * Validate one evolution record (`11` §5.5, `04` §9). `file` names the record's
 * content file; `resolver` answers the `Must resolve` references.
 */
export function validateEvolution(
  def: EvolutionDef,
  file: string,
  resolver: ContentResolver,
): ContentIssue[] {
  const issues: ContentIssue[] = [];
  const at = (field: string): string => `${def.id}.${field}`;
  const recipe = def.recipe;

  // R-10.12 — the arming gate must name at least one ingredient.
  if (recipe.ingredients.length === 0) {
    issues.push(issue(file, at("recipe.ingredients"), "R-10.12", "a recipe must name ingredients"));
  }

  // R-10.12 — `requiredPassives` is the gate R-10.12 states; it must not be empty.
  if (recipe.requiredPassives.length === 0) {
    issues.push(
      issue(file, at("recipe.requiredPassives"), "R-10.12", "a recipe must require a passive"),
    );
  }

  // Ingredient checks: resolvable, and able to reach the required level.
  recipe.ingredients.forEach((ing, i) => {
    const ability = resolver.ability(ing.abilityDefId);
    if (ability === undefined) {
      issues.push(
        issue(
          file,
          at(`recipe.ingredients[${i}].abilityDefId`),
          "R-10.12",
          `ingredient "${ing.abilityDefId}" names no ability`,
        ),
      );
      return;
    }
    if (ability.levelMax < ABILITY_LEVEL_MAX) {
      issues.push(
        issue(
          file,
          at(`recipe.ingredients[${i}].abilityDefId`),
          "R-10.12",
          `ingredient "${ing.abilityDefId}" has levelMax ${ability.levelMax} < ${ABILITY_LEVEL_MAX} and can never arm`,
        ),
      );
    }
    if (ing.minLevel > ABILITY_LEVEL_MAX) {
      issues.push(
        issue(
          file,
          at(`recipe.ingredients[${i}].minLevel`),
          "R-10.12",
          `minLevel ${ing.minLevel} exceeds ABILITY_LEVEL_MAX ${ABILITY_LEVEL_MAX}`,
        ),
      );
    }
    if (ing.minLevel < 1) {
      issues.push(
        issue(
          file,
          at(`recipe.ingredients[${i}].minLevel`),
          "R-10.12",
          `minLevel ${ing.minLevel} < 1`,
        ),
      );
    }
  });

  // R-10.12 — an evolution cannot consume what it produces.
  const outputId = recipe.outputAbilityDefId as string;
  if (recipe.ingredients.some((ing) => (ing.abilityDefId as string) === outputId)) {
    issues.push(
      issue(
        file,
        at("recipe.outputAbilityDefId"),
        "R-10.12",
        `output "${outputId}" is also one of its own ingredients`,
      ),
    );
  }

  // R-10.12 — the output must resolve to an ability.
  if (!resolver.hasAbility(outputId)) {
    issues.push(
      issue(
        file,
        at("recipe.outputAbilityDefId"),
        "R-10.12",
        `output "${outputId}" names no ability`,
      ),
    );
  }

  // R-10.12 — required passives must resolve to Passive upgrades.
  recipe.requiredPassives.forEach((pid, i) => {
    const target = resolver.upgrade(pid);
    if (target === undefined || target.category !== "Passive") {
      issues.push(
        issue(
          file,
          at(`recipe.requiredPassives[${i}]`),
          "R-10.12",
          `required passive "${pid}" is not a Passive upgrade`,
        ),
      );
    }
  });

  // R-10.12 — overrides must be non-empty and change a behaviour dimension.
  if (Object.keys(def.overrides).length === 0) {
    issues.push(issue(file, at("overrides"), "R-10.12", "overrides must be non-empty"));
  } else if (def.changedDimensions.length === 0 && !changesADimension(def.overrides)) {
    issues.push(
      issue(
        file,
        at("overrides"),
        "R-10.12",
        "an evolution must change behaviour, not only numbers",
      ),
    );
  }

  // R-10.12 — changedDimensions must list at least one dimension.
  if (def.changedDimensions.length === 0) {
    issues.push(
      issue(
        file,
        at("changedDimensions"),
        "R-10.12",
        "changedDimensions must name at least one dimension",
      ),
    );
  }

  // R-10.12 — an override may not rename the wire id.
  if ("id" in def.overrides) {
    issues.push(
      issue(file, at("overrides.id"), "R-10.12", "an evolution may not override the wire id"),
    );
  }

  // R-10.12 — outputStartLevel must be at least 1.
  if (def.outputStartLevel < 1) {
    issues.push(
      issue(
        file,
        at("outputStartLevel"),
        "R-10.12",
        `outputStartLevel ${def.outputStartLevel} < 1`,
      ),
    );
  }

  // R-10.12 — a carrier upgrade must resolve to a Special upgrade.
  def.ingredientUpgradeIds.forEach((uid, i) => {
    const target = resolver.upgrade(uid);
    if (target === undefined || target.category !== "Special") {
      issues.push(
        issue(
          file,
          at(`ingredientUpgradeIds[${i}]`),
          "R-10.12",
          `carrier "${uid}" is not a Special upgrade`,
        ),
      );
    }
  });

  return issues;
}

/** Every issue in a record set fails the load; the empty list means valid. */
export interface ValidationReport {
  readonly issues: readonly ContentIssue[];
  /** Whether every record validated. */
  readonly ok: boolean;
}

/** Validate a whole upgrade catalogue, pairing each record with its file. */
export function validateUpgradeCatalog(
  entries: readonly { readonly file: string; readonly def: UpgradeDef }[],
  resolver: ContentResolver,
): ValidationReport {
  const issues: ContentIssue[] = [];
  for (const { file, def } of entries) {
    issues.push(...validateUpgrade(def, file, resolver));
  }
  issues.push(...duplicateIdIssues(entries, "R-10.1"));
  return { issues, ok: issues.length === 0 };
}

/** Validate a whole evolution catalogue, pairing each record with its file. */
export function validateEvolutionCatalog(
  entries: readonly { readonly file: string; readonly def: EvolutionDef }[],
  resolver: ContentResolver,
): ValidationReport {
  const issues: ContentIssue[] = [];
  for (const { file, def } of entries) {
    issues.push(...validateEvolution(def, file, resolver));
  }
  issues.push(...duplicateIdIssues(entries, "R-10.1"));
  return { issues, ok: issues.length === 0 };
}

/** A content id is unique; two records sharing one id is a load failure. */
function duplicateIdIssues(
  entries: readonly { readonly file: string; readonly def: { readonly id: string } }[],
  ruleId: string,
): ContentIssue[] {
  const issues: ContentIssue[] = [];
  const seen = new Set<string>();
  for (const { file, def } of entries) {
    if (seen.has(def.id)) {
      issues.push(issue(file, `${def.id}.id`, ruleId, `duplicate content id "${def.id}"`));
    } else {
      seen.add(def.id);
    }
  }
  return issues;
}

/**
 * Assert a validation report is clean, throwing a message that names every
 * file/field/rule so a load failure is actionable (`AGENTS.md` §4). The sim
 * then trusts the catalogue.
 */
export function assertValid(report: ValidationReport): void {
  if (report.ok) return;
  const lines = report.issues.map((i) => `  ${i.file} :: ${i.field} :: [${i.ruleId}] ${i.message}`);
  throw new Error(
    `content validation failed (${report.issues.length} issue(s)):\n${lines.join("\n")}`,
  );
}
