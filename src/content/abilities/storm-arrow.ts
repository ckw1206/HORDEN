/**
 * `storm_arrow` — class-pool ability of the Archer (`R-21.1`, `R-21.11`).
 * Lightning · projectile · interval.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const stormArrow: AbilityDef = {
  id: "storm_arrow" as AbilityDef["id"],
  name: "Stormfletch Arrow",
  description: "A crackling arrow that shocks its mark and leaps to the nearest unhit foe.",
  nameZhHant: "雷羽箭",
  descriptionZhHant: "帶電的箭矢，電擊目標並彈向最近的未命中敵人。",
  iconId: "ico_storm_arrow",
  element: "Lightning",
  category: "projectile",
  synergyTags: ["element:lightning"],
  rarity: "Rare",

  trigger: "interval",
  attackIntervalS: 1.6,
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

  baseDamage: 10,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [{ kind: "Shock", chance: 0.35 }],
  multiHitTicks: 1,
  multiHitIntervalS: 0,
  piercing: 0,
  projectileCount: 1,
  spreadJitterDeg: 2,
  bounceCount: 3,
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
      effectText: "Stormfletch Arrow damage +20%.",
      effectTextZhHant: "雷羽箭傷害 +20%。",
    },
    {
      level: 3,
      bounceCountAdd: 1,
      effectText: "Bounces one more time.",
      effectTextZhHant: "多彈跳一次。",
    },
    {
      level: 4,
      statusChanceAdd: [0.15],
      effectText: "Shock chance +15%.",
      effectTextZhHant: "感電機率 +15%。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      effectText: "Stormfletch Arrow damage +35%.",
      effectTextZhHant: "雷羽箭傷害 +35%。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
