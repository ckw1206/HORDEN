/**
 * `content/classes/types` — the class record (`11` §13.1, `R-20.1`).
 */

import type { ClassId, DashStyleKey, GearSlot, UpgradeStatKey } from "@/content/keys";
import type { AbilityDefId } from "@/core/ids";

/** One class stat entry (`R-20.2`), in the pools of `R-6.2`. A negative value is legal. */
export interface ClassStatModifier {
  readonly stat: UpgradeStatKey;
  /** `pct` adds a fraction into the stat's pool; `flat` adds the stat's own unit. */
  readonly mode: "flat" | "pct";
  readonly value: number;
}

/** `R-23.3` — the weapon types a class can hold. */
export type WeaponType = "bow" | "staff" | "sword_shield" | "greatsword";

/** The class record (`R-20.1`): the stat block, the basic attack and the dash style. */
export interface ClassDef {
  readonly id: ClassId;
  readonly displayName: string;
  readonly nameZhHant?: string;
  /** The hero's personal name, shown as the character's name; the class name is its role label (`08` §5.2). */
  readonly heroName: string;
  readonly heroNameZhHant?: string;
  /** The camp creature panel's line (`04` §15.4). */
  readonly roleLine: string;
  readonly roleLineZhHant?: string;
  /** `R-20.2` — `baseMaxHealth = PLAYER_BASE_HEALTH × healthMult`. */
  readonly healthMult: number;
  /** `R-20.2` — the creature's `baseMoveSpeedMult`. */
  readonly moveSpeedMult: number;
  /** `R-20.12` — `CLASS_CRIT_CHANCE_MAX`: the most crit chance the class's damage carries, in `[0, 1]`. */
  readonly critChanceMax: number;
  /** `R-20.13` — `CLASS_ATTACK_RANGE_MAX` in metres: the longest `range` any of the class's abilities reaches. */
  readonly attackRangeMax: number;
  /** `R-20.2` — the remaining rows, folded once at run start (`R-20.3`). */
  readonly statModifiers: readonly ClassStatModifier[];
  /** `R-20.6` — the starting ability. */
  readonly basicAttackId: AbilityDefId;
  /** `R-21.2` — a dash-style registry key. */
  readonly dashStyle: DashStyleKey;
  /** `R-23.3` — the weapon types the class can hold; the first is the default. */
  readonly weaponTypes: readonly WeaponType[];
  /** `R-23.1` — the gear slots the class holds: its class slots, then the universal ones. */
  readonly slots: readonly GearSlot[];
  /** `R-22.12` — the id of the class's skill tree (`content/skill-trees`). */
  readonly treeId: string;
}
