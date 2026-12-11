/**
 * `ember_mote` — the Mage's basic attack (`R-20.6`, `R-21.11`).
 * Fire · homing projectile · interval.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const emberMote: AbilityDef = {
  id: "ember_mote" as AbilityDef["id"],
  name: "Ember Mote",
  description: "A fast homing ember chases the nearest foe for 44 damage and can set it alight.",
  nameZhHant: "燼火微光",
  descriptionZhHant: "快速的追蹤餘燼飛向最近的敵人，造成 44 點傷害，並可能點燃敵人。",
  iconId: "ico_ember_mote",
  element: "Fire",
  category: "projectile",
  synergyTags: ["element:fire", "dot"],
  rarity: "Common",

  trigger: "interval",
  attackIntervalS: 1.15,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "nearest",
  targetFilter: "enemy",
  range: 15,
  requireLineOfSight: false,
  aimInherit: false,

  shape: "point",
  radiusM: 0,
  angleDeg: 45,
  areaDurationS: 0,
  areaTickIntervalS: 0.5,

  deliveryKind: "projectile",
  motion: "homing",
  homingTurnRateRadPerS: 3.5,
  ballistic: false,
  projectileSpeed: 14,
  lifetimeS: 3.0,

  baseDamage: 44,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [{ kind: "Burn", chance: 0.2 }],
  multiHitTicks: 1,
  multiHitIntervalS: 0,
  piercing: 0,
  projectileCount: 1,
  spreadJitterDeg: 2,
  bounceCount: 0,
  knockback: 0,
  stunChance: 0,
  chainCount: 0,
  chainRangeM: 0,

  summon: null,

  levelDescriptions: [],
  upgradeTrack: [
    {
      level: 2,
      baseDamageMult: 1.2,
      effectText: "Ember Mote damage +20%.",
      effectTextZhHant: "燼火微光傷害 +20%。",
    },
    {
      level: 3,
      statusChanceAdd: [0.15],
      effectText: "Burn chance +15%.",
      effectTextZhHant: "燃燒機率 +15%。",
    },
    {
      level: 4,
      projectileCountAdd: 1,
      effectText: "Casts one more mote.",
      effectTextZhHant: "多施放一顆餘燼。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      effectText: "Ember Mote damage +35%.",
      effectTextZhHant: "燼火微光傷害 +35%。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
