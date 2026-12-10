/**
 * `content/classes` — the `ClassDef` catalogue barrel (`11` §13.1, `R-20.1`, L1): the three
 * class records, the weapon-type entries, the section's constants and the load-time
 * validator. Adding a class is one record file and one element in {@link CLASS_DEFS}.
 */

import { archer } from "./archer";
import { mage } from "./mage";
import type { ClassDef } from "./types";
import { warrior } from "./warrior";

export type { ClassDef, ClassStatModifier, WeaponType } from "./types";
export { archer } from "./archer";
export { mage } from "./mage";
export { warrior } from "./warrior";
export {
  AOE_BENCH_DENSITY,
  AOE_BENCH_MARGIN,
  BASIC_ATTACK_INTERVAL_FLOOR_S,
  BLINK_IFRAME_S,
  BOUNCE_DAMAGE_FALLOFF,
  BOUNCE_RANGE_M,
  CLASS_POOL_MIN_ABILITIES,
  CLASS_START_DPS_MIN,
  CONTAGION_MAX_TARGETS,
  CONTAGION_RADIUS_M,
  EVADE_CHANCE_CAP,
  LEAP_DISTANCE_M,
  LEAP_DURATION_S,
  LEAP_LANDING_DAMAGE,
  LEAP_LANDING_KNOCKBACK_MPS,
  LEAP_LANDING_RADIUS_M,
  RETURN_CATCH_RADIUS_M,
  SKILL_CDR_CAP,
  SKILL_CDR_FLOOR,
} from "./constants";
export {
  SWORD_SHIELD_DAMAGE_PCT,
  SWORD_SHIELD_SPEED_PCT,
  GREATSWORD_ARC_ADD_DEG,
  GREATSWORD_DAMAGE_PCT,
  GREATSWORD_SPEED_PCT,
  WEAPON_TYPE_ARC_ADD_DEG,
  WEAPON_TYPE_MODIFIERS,
} from "./weapon-types";
export {
  basicAttackDamage,
  basicAttackRate,
  classStat,
  dashPeriodS,
  validateClasses,
} from "./validate";
export type { ClassIssue } from "./validate";
export { areaScores, classPools, validateKits } from "./area-benchmark";
export type { AreaScores, AreaTool } from "./area-benchmark";

/** Every class record, in `R-20.1`'s roster order. */
export const CLASS_DEFS: readonly ClassDef[] = [archer, mage, warrior];

/**
 * `R-20.12` — true when stat `stat` is a crit stat and class `def`'s crit ceiling is 0, so the
 * stat does nothing for that class.
 */
export function critStatInert(def: ClassDef | undefined, stat: string): boolean {
  return (
    def !== undefined &&
    def.critChanceMax === 0 &&
    (stat === "critChance" || stat === "critMultiplier")
  );
}

/** The class record for `id`, or `undefined`. A scan of three rows, no key order. */
export function classById(id: string): ClassDef | undefined {
  for (const def of CLASS_DEFS) if (def.id === id) return def;
  return undefined;
}
