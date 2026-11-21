/**
 * `sim/player/run-class` — the class block a run carries (`R-20.1`–`R-20.3`, `R-20.12`, `R-20.13`): the
 * two base multipliers' results, the basic attack, the dash style, the crit ceiling and the reach, resolved
 * once at run start from the creature record and never written afterwards.
 */

import {
  classById,
  WEAPON_TYPE_MODIFIERS,
  type ClassDef,
  type WeaponType,
} from "@/content/classes";
import type { CharacterDef } from "@/content/creatures";
import type { ClassId, DashStyleKey } from "@/content/keys";
import { foldRunStartEntries } from "../progression/derived-stats";
import type { RunProgression } from "../progression/run-progression";

/** The run's class constants. */
export interface RunClass {
  readonly classId: ClassId;
  /** `R-7.11`, `R-20.2` — the `baseMaxHealth` term of `R-7.1`. */
  readonly baseMaxHealth: number;
  /** `R-3.1`, `R-20.2` — the factor on `PLAYER_MAX_SPEED_MPS`. */
  readonly moveSpeedMult: number;
  /** `R-20.6` — the ability the `basicAttack*` keys reach. */
  readonly basicAttackId: string;
  /** `R-21.2` — the dash-style registry key. */
  readonly dashStyle: DashStyleKey;
  /** `R-20.12` — the class's `CLASS_CRIT_CHANCE_MAX`, the ceiling on the player's crit chance. */
  readonly critChanceMax: number;
  /** `R-20.13` — the class's `CLASS_ATTACK_RANGE_MAX`, the ceiling on every player ability's `range`. */
  readonly attackRangeMax: number;
  /** `R-23.3`, `R-23.15` — the weapon type in effect: the equipped weapon's, else the class default. */
  readonly weaponType: WeaponType | undefined;
}

/**
 * Resolve `creature`'s class block and fold its run-start entries into `run` (`R-20.3`):
 * the creature's `statModifiers`, then the weapon type's entries (`R-23.3`): `weaponType` when
 * the class holds it, else the class's default. Returns `null`, folding nothing, for no creature or an unknown class.
 */
export function startRunClass(
  run: RunProgression,
  creature: CharacterDef | undefined,
  weaponType?: WeaponType,
): RunClass | null {
  if (creature === undefined) return null;
  const def: ClassDef | undefined = classById(creature.classId);
  if (def === undefined) return null;
  foldRunStartEntries(run, creature.statModifiers, creature.id);
  // `R-23.15`: an equipped weapon's type replaces the class default, when the class holds it.
  const weapon =
    weaponType !== undefined && def.weaponTypes.includes(weaponType)
      ? weaponType
      : def.weaponTypes[0];
  if (weapon !== undefined) foldRunStartEntries(run, WEAPON_TYPE_MODIFIERS[weapon], weapon);
  return {
    classId: def.id,
    baseMaxHealth: creature.baseMaxHealth,
    moveSpeedMult: creature.baseMoveSpeedMult,
    basicAttackId: creature.startingAbilityId,
    dashStyle: def.dashStyle,
    critChanceMax: def.critChanceMax,
    attackRangeMax: def.attackRangeMax,
    weaponType: weapon,
  };
}
