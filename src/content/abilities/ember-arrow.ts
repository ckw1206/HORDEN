/**
 * `ember_arrow` — class-pool ability of the Archer (`R-21.1`, `R-21.11`).
 * Fire · projectile · interval.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const emberArrow: AbilityDef = {
  id: "ember_arrow" as AbilityDef["id"],
  name: "Cinderfletch Arrow",
  description: "An arrow trailing embers that can set its mark alight.",
  nameZhHant: "燼羽箭",
  descriptionZhHant: "拖著餘燼的箭矢，可點燃目標。",
  iconId: "ico_ember_arrow",
  element: "Fire",
  category: "projectile",
  synergyTags: ["element:fire", "dot"],
  rarity: "Rare",

  trigger: "interval",
  attackIntervalS: 1.4,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "nearest",
  targetFilter: "enemy",
  range: 18,
  requireLineOfSight: false,
  aimInherit: false,

  shape: "point",
  radiusM: 0,
  angleDeg: 45,
  areaDurationS: 0,
  areaTickIntervalS: 0.5,

  deliveryKind: "projectile",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 30,
  lifetimeS: 3.0,

  baseDamage: 11,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [{ kind: "Burn", chance: 0.45 }],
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
      effectText: "Cinderfletch Arrow damage +20%.",
      effectTextZhHant: "燼羽箭傷害 +20%。",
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
      effectText: "Looses one more arrow.",
      effectTextZhHant: "多射出一支箭。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      effectText: "Cinderfletch Arrow damage +35%.",
      effectTextZhHant: "燼羽箭傷害 +35%。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
