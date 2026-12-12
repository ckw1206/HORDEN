/**
 * `content/creatures/types` — the player creature record (`11` §5.1, `R-15.8`).
 *
 * The directory is `creatures/`; the interface keeps the name `CharacterDef` that `04`, `05`,
 * `12` and `16` cite (`11` §5.1.1's type-name ruling). The id brand is `CreatureId`
 * (`core/ids`); the record's `id` is its slug.
 */

import type { ClassId, UpgradeStatKey } from "@/content/keys";
import type { AbilityDefId } from "@/core/ids";

/** `R-15.8` — one additive modifier a creature carries, in the pools of `R-6.2`. */
export interface StatModifier {
  /** The stat the modifier feeds (`03` §4). */
  readonly stat: UpgradeStatKey;
  /** `pct` adds a percentage into the stat's pool (`R-6.2`); `flat` adds resource units. */
  readonly mode: "flat" | "pct";
  /** Flat: resource units; pct: a fraction (`0.04` is +4%). */
  readonly value: number;
}

/** The player creature record (`11` §5.1). */
export interface CharacterDef {
  /** The slug (`R-15.7`). */
  readonly id: string;
  /** Original IP (init brief §1.2). */
  readonly displayName: string;
  /** Character-select copy (init brief §12.2). */
  readonly description: string;
  /** `zh-Hant-TW` display name; display-only, excluded from `contentVersion` canonicalisation (`11` §4 (11.4.9)). */
  readonly nameZhHant?: string;
  /** `zh-Hant-TW` character-select copy; display-only, excluded from `contentVersion` canonicalisation (`11` §4 (11.4.9)). */
  readonly descriptionZhHant?: string;
  /** The presentation key (`09`). */
  readonly modelId: string;
  /** `R-20.1` — the class this creature plays; its stat block is the class's (`R-20.2`). */
  readonly classId: ClassId;

  /** `R-15.8` — base max health. */
  readonly baseMaxHealth: number;
  /** `R-15.8` — base move speed multiplier; `1.0` is the reference profile. */
  readonly baseMoveSpeedMult: number;
  /** `R-15.8` — additive modifiers, each within `CREATURE_STAT_MULT_MAX`; the class block (`R-20.3`). */
  readonly statModifiers: readonly StatModifier[];

  /** Occupies active slot 0, unremovable (`R-5.1`, `R-5.2`). */
  readonly startingAbilityId: AbilityDefId;
  /**
   * The always-on passive instance (`04` §5.3), or `null` for a creature with no passive
   * (`R-15.8`'s amendment); every shipped creature names one (D-668), and the hub shows
   * the passive's name and text.
   */
  readonly passiveTraitId: string | null;
  /** The creature's single ultimate (`R-5.1`, `R-5.15`). */
  readonly ultimateId: AbilityDefId;

  /** The creature's own tag set; the universe `compatibleTags` resolve against (`R-10.6`, `R-10.13`). */
  readonly tags: readonly string[];

  /** `R-15.7` — the `UnlockDef` that grants this creature (`11` §5.16). */
  readonly unlockRequirementId: string;
}
