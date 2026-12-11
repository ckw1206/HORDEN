/**
 * `swiftshot` — the Archer's basic attack (`R-20.6`, `R-21.11`).
 * Physical · projectile · interval.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const swiftshot: AbilityDef = {
  id: "swiftshot" as AbilityDef["id"],
  name: "Swiftshot",
  description: "Every 0.8 s, shoots a fast arrow at the nearest foe within 18 m.",
  nameZhHant: "迅矢",
  descriptionZhHant: "每 0.8 秒向 18 公尺內最近的敵人射出一支快箭。",
  iconId: "ico_swiftshot",
  element: "Physical",
  category: "projectile",
  synergyTags: ["element:physical", "crit"],
  rarity: "Common",

  trigger: "interval",
  attackIntervalS: 0.8,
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

  baseDamage: 32,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [],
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
      effectText: "Swiftshot damage +20%.",
      effectTextZhHant: "迅矢傷害 +20%。",
    },
    {
      level: 3,
      projectileCountAdd: 1,
      effectText: "Looses one more arrow.",
      effectTextZhHant: "多射出一支箭。",
    },
    {
      level: 4,
      critChanceAdd: 0.05,
      effectText: "Crit chance +5%.",
      effectTextZhHant: "暴擊機率 +5%。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      piercingAdd: 2,
      critChanceAdd: 0.1,
      effectText:
        "Piercing Volley: damage +35%, arrows pierce 2 foes and crit chance +10%. Every arrow burns with a golden comet tail.",
      effectTextZhHant:
        "穿透箭雨：傷害 +35%，箭矢穿透 2 名敵人，暴擊機率 +10%；每支箭拖著金色流光。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
