/**
 * `content/evolutions/types` — the `EvolutionDef` content record (`04` §9.1,
 * `11` §5.5, L1). **`04` §9 owns this shape; `11` §5.5 is the consumer** and
 * conforms to it (`AGENTS.md` §1). An evolution is data only: the recipe's
 * `overrides` is a `Partial<AbilityDef>` merged over the base def at run time
 * by the evolution system — no bespoke code per evolution (`R-10.14`).
 *
 * This module is types only — no records, no registry, no validation.
 */

import type { AbilityDef } from "@/content/abilities";
import type { AbilityDefId } from "@/core/ids";
import type { Rarity } from "@/core/content-enums";
import type { EvolutionDimension } from "@/content/keys";

/** One ingredient of an evolution: an ability owned at or above `minLevel` (`R-10.12`). */
export interface EvolutionIngredient {
  /** The ingredient ability (`04` §9.1). */
  readonly abilityDefId: AbilityDefId;
  /** The level the ingredient must reach to arm the recipe (`R-10.12`). */
  readonly minLevel: number;
}

/**
 * The arming gate (`04` §9.1, `R-10.12` step 1). A recipe is armed iff every
 * ingredient is owned at `≥ minLevel` and every required passive at `≥ 1`.
 */
export interface EvolutionRecipe {
  /** The ability id the evolution produces (`04` §9.1). */
  readonly outputAbilityDefId: AbilityDefId;
  /** The ingredients, each with its per-ingredient `minLevel`. */
  readonly ingredients: readonly EvolutionIngredient[];
  /** Passive upgrade ids owned at `≥ 1` (`R-10.12`). */
  readonly requiredPassives: readonly string[];
}

/** The evolution content record (`04` §9.1, `11` §5.5). */
export interface EvolutionDef {
  /** Stable unique slug, `evo_`-prefixed. */
  readonly id: string;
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
  /** Authored `Epic`+ (`04` §9.1). */
  readonly rarity: Rarity;
  /** The arming gate (`R-10.12`). */
  readonly recipe: EvolutionRecipe;
  /** The output's starting level; default 1 (`R-10.12` step 2). */
  readonly outputStartLevel: number;
  /** Behaviour deltas merged over the output's base def; must be non-empty (`R-10.12`). */
  readonly overrides: Partial<AbilityDef>;
  /** Tie-break when several recipes resolve (`04` §9.4). */
  readonly priority: number;
  /** The `Special` carrier upgrade id(s) that offer this evolution. */
  readonly ingredientUpgradeIds: readonly string[];
  /** Character-compatibility tags (`R-10.6`). */
  readonly compatibleTags: readonly string[];
  /** The behavioural dimensions `overrides` changes; `≥ 1` required (`R-10.12`). */
  readonly changedDimensions: readonly EvolutionDimension[];
  /** UI copy for the evolution card. */
  readonly effectText: string;
  /** `zh-Hant-TW` evolution card copy; display-only, excluded from `contentVersion` canonicalisation (`11` §4 (11.4.9)). */
  readonly effectTextZhHant?: string;
}
