/**
 * `content/classes/validate` — the load-time checks on the class table (`11` §13.2):
 * the six orderings of `R-20.5` and the starting damage floor of `R-20.10`. Every
 * comparison is strict and every failure names the class file, the field and the rule.
 * Pure: records in, issues out.
 */

import type { AbilityDef } from "@/content/abilities";
import type { ClassId, UpgradeStatKey } from "@/content/keys";
import {
  DASH_CHARGE_RECHARGE_S,
  DASH_RECHARGE_FLOOR_MULT,
  PLAYER_BASE_HEALTH,
  PLAYER_MAX_SPEED_MPS,
} from "@/content/player";
import { CLASS_START_DPS_MIN } from "./constants";
import type { ClassDef, ClassStatModifier, WeaponType } from "./types";
import { WEAPON_TYPE_MODIFIERS } from "./weapon-types";

/** One failed check; the same shape as the content registry's issue. */
export interface ClassIssue {
  readonly file: string;
  readonly field: string;
  readonly ruleId: string;
  readonly message: string;
}

/** The basic-attack numbers a measure reads; `undefined` when the record is missing. */
type BasicAttack = Pick<AbilityDef, "attackIntervalS" | "baseDamage"> | undefined;

function sumOf(entries: readonly ClassStatModifier[], stat: UpgradeStatKey): number {
  let total = 0;
  for (const entry of entries) if (entry.stat === stat) total += entry.value;
  return total;
}

/** A class stat's value with one weapon type's entries added (`R-20.3`, `R-23.3`). */
export function classStat(def: ClassDef, stat: UpgradeStatKey, weapon?: WeaponType): number {
  const own = sumOf(def.statModifiers, stat);
  return weapon === undefined ? own : own + sumOf(WEAPON_TYPE_MODIFIERS[weapon], stat);
}

/** `R-3.16` — the dash recharge period in seconds for `ΣdashRechargePct = pct`. */
export function dashPeriodS(pct: number): number {
  const period = DASH_CHARGE_RECHARGE_S * (1 - pct);
  const floor = DASH_CHARGE_RECHARGE_S * DASH_RECHARGE_FLOOR_MULT;
  return period < floor ? floor : period;
}

/** `R-20.5` — basic-attack hits per second, weapon type included. */
export function basicAttackRate(def: ClassDef, basic: BasicAttack, weapon: WeaponType): number {
  return (1 + classStat(def, "basicAttackSpeedPct", weapon)) / (basic?.attackIntervalS ?? NaN);
}

/** `R-20.5` — basic-attack damage per hit, weapon type included. */
export function basicAttackDamage(def: ClassDef, basic: BasicAttack, weapon: WeaponType): number {
  return (basic?.baseDamage ?? NaN) * (1 + classStat(def, "basicAttackDamagePct", weapon));
}

interface Ordering {
  /** The record field the measure reads, named in a failure. */
  readonly field: string;
  readonly label: string;
  /** Classes from the largest measure to the smallest. */
  readonly order: readonly [ClassId, ClassId, ClassId];
  readonly measure: (def: ClassDef, basic: BasicAttack, weapon: WeaponType) => number;
}

/** `R-20.5`'s table, one row per measured value. */
const ORDERINGS: readonly Ordering[] = [
  {
    field: "healthMult",
    label: "max health",
    order: ["warrior", "archer", "mage"],
    measure: (def) => PLAYER_BASE_HEALTH * def.healthMult,
  },
  {
    field: "statModifiers.damageReduction",
    label: "damage reduction",
    order: ["warrior", "archer", "mage"],
    measure: (def) => classStat(def, "damageReduction"),
  },
  {
    field: "moveSpeedMult",
    label: "move speed",
    order: ["archer", "mage", "warrior"],
    measure: (def) => PLAYER_MAX_SPEED_MPS * def.moveSpeedMult,
  },
  {
    field: "statModifiers.dashRechargePct",
    label: "dash recharge rate",
    order: ["archer", "mage", "warrior"],
    measure: (def) => 1 / dashPeriodS(classStat(def, "dashRechargePct")),
  },
  {
    field: "statModifiers.areaDamagePct",
    label: "area damage",
    order: ["mage", "warrior", "archer"],
    measure: (def) => 1 + classStat(def, "areaDamagePct"),
  },
  {
    field: "statModifiers.skillCooldownPct",
    label: "skill cast speed",
    order: ["archer", "warrior", "mage"],
    measure: (def) => 1 / (1 - classStat(def, "skillCooldownPct")),
  },
  {
    field: "statModifiers.basicAttackSpeedPct",
    label: "basic-attack speed",
    order: ["archer", "warrior", "mage"],
    measure: basicAttackRate,
  },
  {
    field: "statModifiers.basicAttackDamagePct",
    label: "basic-attack damage",
    order: ["warrior", "archer", "mage"],
    measure: basicAttackDamage,
  },
];

function fileOf(id: string): string {
  return `content/classes/${id}.ts`;
}

/**
 * Validate the class table against `R-20.1`, `R-20.5`, `R-20.10` and `R-20.12`. `abilityById` resolves
 * each class's basic attack.
 */
export function validateClasses(
  classes: readonly ClassDef[],
  abilityById: ReadonlyMap<string, AbilityDef>,
): readonly ClassIssue[] {
  const issues: ClassIssue[] = [];
  const byId = new Map<string, ClassDef>();
  for (const def of classes) {
    if (byId.has(def.id)) {
      issues.push({
        file: fileOf(def.id),
        field: `${def.id}.id`,
        ruleId: "R-20.1",
        message: `duplicate class id "${def.id}"`,
      });
    }
    byId.set(def.id, def);
    if (!(def.critChanceMax >= 0 && def.critChanceMax <= 1)) {
      issues.push({
        file: fileOf(def.id),
        field: `${def.id}.critChanceMax`,
        ruleId: "R-20.12",
        message: `critChanceMax ${def.critChanceMax} is outside [0, 1]`,
      });
    }
    if (def.weaponTypes.length === 0) {
      issues.push({
        file: fileOf(def.id),
        field: `${def.id}.weaponTypes`,
        ruleId: "R-23.3",
        message: "a class needs at least one weapon type",
      });
    }
    const basic = abilityById.get(def.basicAttackId);
    if (basic === undefined) {
      issues.push({
        file: fileOf(def.id),
        field: `${def.id}.basicAttackId`,
        ruleId: "R-20.6",
        message: `no ability record "${def.basicAttackId}"`,
      });
      continue;
    }
    // R-20.10: the basic attack alone reaches the floor with every weapon type.
    for (const weapon of def.weaponTypes) {
      const dps = basicAttackDamage(def, basic, weapon) * basicAttackRate(def, basic, weapon);
      if (!(dps >= CLASS_START_DPS_MIN)) {
        issues.push({
          file: fileOf(def.id),
          field: `${def.id}.basicAttackId`,
          ruleId: "R-20.10",
          message: `basic attack with ${weapon} deals ${dps} per second, below CLASS_START_DPS_MIN`,
        });
      }
    }
  }

  // R-20.5: each ordering, strictly, for every weapon type of both classes of a pair.
  for (const ordering of ORDERINGS) {
    for (let i = 0; i + 1 < ordering.order.length; i += 1) {
      const higher = byId.get(ordering.order[i]!);
      const lower = byId.get(ordering.order[i + 1]!);
      if (higher === undefined || lower === undefined) continue;
      const higherBasic = abilityById.get(higher.basicAttackId);
      const lowerBasic = abilityById.get(lower.basicAttackId);
      for (const hw of higher.weaponTypes) {
        for (const lw of lower.weaponTypes) {
          const a = ordering.measure(higher, higherBasic, hw);
          const b = ordering.measure(lower, lowerBasic, lw);
          if (a > b) continue;
          issues.push({
            file: fileOf(lower.id),
            field: `${lower.id}.${ordering.field}`,
            ruleId: "R-20.5",
            message: `${ordering.label}: ${higher.id} (${hw}) ${a} must exceed ${lower.id} (${lw}) ${b}`,
          });
        }
      }
    }
  }
  return issues;
}
