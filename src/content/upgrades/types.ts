/**
 * `content/upgrades/types` — the `UpgradeDef` content record and its nested
 * shapes (`04` §7.1/§7.3, `11` §5.4, L1). An upgrade is **content data, not a
 * code branch** (`R-10.14`): every field here is a value a designer authors,
 * and the only code an upgrade reaches is the `applyEffect` dispatch the sim's
 * `UpgradeSystem` runs.
 *
 * **Why one `UpgradeDef` and not one per category.** The five categories of
 * `R-10.1` differ in slot accounting and effect target (`04` §7.2), not in wire
 * shape; forking the interface per category would make "add a passive" an edit
 * to a shared type, breaking `04` §1's data-only promise. The category is a
 * field, checked by the validator against that category's rule.
 *
 * This module is types only — no records, no registry, no validation. The
 * validator lives in `content/registry/validate.ts` and runs at load (`11` §2,
 * `AGENTS.md` §4: *data is validated at load, then trusted*).
 */

import type { AbilityDef } from "@/content/abilities";
import type { AbilityDefId, UpgradeDefId } from "@/core/ids";
import type { Rarity, UpgradeCategory } from "@/core/content-enums";
import type { StatusKind } from "@/core/content-enums";
import type { ClassId, SynergyTag, TriggerOn, UpgradeStatKey } from "@/content/keys";

/** The effect a `grantTrigger` runs when its hook fires (`04` §7.3, `R-5.14`). */
export type TriggerEffect =
  | {
      readonly kind: "dealDamage";
      readonly baseDamage: number;
      readonly element: string;
      readonly chance: number;
    }
  | {
      readonly kind: "applyStatus";
      readonly statusKind: StatusKind;
      readonly chance: number;
      readonly durationS?: number;
    }
  | { readonly kind: "grantShield"; readonly amount: number; readonly durationS: number }
  | { readonly kind: "heal"; readonly amount: number };

/** How a `statModifier` folds into the R-6.2 pools. */
export type StatModifierMode = "flat" | "pct";

/**
 * The tagged union of upgrade effects (`04` §7.3, `11` §5.4) — the complete MVP
 * expressive surface. Adding an effect kind is a new union member handled by
 * one `applyEffect` switch in `UpgradeSystem`; it is not a content
 * `kind` branch (`AGENTS.md` §3, `04` §7.3).
 */
export type UpgradeEffect =
  | {
      readonly kind: "statModifier";
      readonly stat: UpgradeStatKey;
      readonly mode: StatModifierMode;
      readonly value: number;
    }
  | { readonly kind: "abilityUpgrade"; readonly abilityId: AbilityDefId }
  | { readonly kind: "grantAbility"; readonly abilityId: AbilityDefId }
  | { readonly kind: "grantPassive"; readonly passiveId: string }
  | {
      readonly kind: "behaviourOverride";
      readonly abilityId: AbilityDefId;
      readonly patch: Partial<AbilityDef>;
    }
  | { readonly kind: "grantTrigger"; readonly on: TriggerOn; readonly effect: TriggerEffect }
  | { readonly kind: "evolution"; readonly evolutionId: string }
  /** `R-21.14` — makes the named arrow attribute the class's active one, replacing any other. */
  | { readonly kind: "setArrowAttribute"; readonly attributeId: string };

/** An upgrade's eligibility prerequisite (`R-10.10`, `04` §7.5). All must hold. */
export interface Prerequisite {
  /** Which predicate to evaluate. */
  readonly kind: "abilityOwned" | "abilityLevel" | "upgradeCount" | "playerLevel";
  /** The ability or upgrade id; empty for `playerLevel`. */
  readonly ref: string;
  /** The level / count / player level the predicate compares against. */
  readonly value: number;
}

/**
 * The upgrade content record (`04` §7.1, `11` §5.4). Required fields have no
 * default and are rejected by the validator when absent.
 */
export interface UpgradeDef {
  /** Stable unique slug; the R-10.5 sort tie-break key. */
  readonly id: UpgradeDefId;
  /** Display name (original IP). */
  readonly name: string;
  /** Card copy (`08-ui-ux`). */
  readonly description: string;
  /** `zh-Hant-TW` display name; display-only, excluded from `contentVersion` canonicalisation (`11` §4 (11.4.9)). */
  readonly nameZhHant?: string;
  /** `zh-Hant-TW` card copy; display-only, excluded from `contentVersion` canonicalisation (`11` §4 (11.4.9)). */
  readonly descriptionZhHant?: string;
  /** Presentation key, resolved by `render`. */
  readonly iconId: string;
  /** One of `R-10.1`'s five categories. */
  readonly category: UpgradeCategory;
  /** One of `R-10.2`'s four rarities. */
  readonly rarity: Rarity;
  /** Cap, checked against the category's `R-10.8` cap. */
  readonly maxLevel: number;
  /** Character-compatibility tags (`R-10.6`); `["any"]` = all creatures. */
  readonly compatibleTags: readonly string[];
  /** Weighting tags (`R-10.13`); a subset of the synergy vocabulary. */
  readonly synergyTags: readonly SynergyTag[];
  /** All must hold (`R-10.10`). */
  readonly prerequisites: readonly Prerequisite[];
  /** Ids that cannot coexist with this one (`04` §7.5). */
  readonly excludes: readonly string[];
  /** When true, offered at most once per run (`04` §7.5). */
  readonly uniquePerRun: boolean;
  /** One or more effect records (`04` §7.3). */
  readonly effects: readonly UpgradeEffect[];
  /** True only for `R-9.11` fallback-pool members. */
  readonly fallback: boolean;
  /**
   * `R-21.12` — the classes the upgrade is offered to. Absent means every class; present
   * and not containing the run's class makes the upgrade ineligible (`R-10.6`).
   */
  readonly classIds?: readonly ClassId[];
}
