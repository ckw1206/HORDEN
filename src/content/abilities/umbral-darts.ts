/**
 * `umbral_darts` — pool ability, spread (`04` §3.1 #8). Shadow · projectile ·
 * interval.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const umbralDarts: AbilityDef = {
  id: "umbral_darts" as AbilityDef["id"],
  name: "Umbral Darts",
  description: "Every 1.5 s, fires 3 shadow darts in a fan at a random foe in range.",
  nameZhHant: "暗影飛鏢",
  descriptionZhHant: "每 1.5 秒朝範圍內的隨機敵人呈扇形射出 3 枚暗影飛鏢。",
  iconId: "ico_umbral_darts",
  element: "Shadow",
  category: "projectile",
  synergyTags: ["multiElement", "crit"],
  rarity: "Common",

  trigger: "interval",
  attackIntervalS: 1.5,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "random_valid",
  targetFilter: "enemy",
  range: 14,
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
  projectileSpeed: 18,
  lifetimeS: 3.0,

  baseDamage: 9,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.15, 1.15, 1.15, 1.55],

  statusApplications: [],
  multiHitTicks: 1,
  multiHitIntervalS: 0,
  piercing: 0,
  projectileCount: 3,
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
      baseDamageMult: 1.15,
      effectText: "Umbral Darts damage +15%.",
      effectTextZhHant: "暗影飛鏢傷害 +15%。",
    },
    {
      level: 3,
      projectileCountAdd: 1,
      effectText: "Fires one extra dart.",
      effectTextZhHant: "多發射一枚飛鏢。",
    },
    {
      level: 4,
      critChanceAdd: 0.05,
      effectText: "Crit chance +5%.",
      effectTextZhHant: "爆擊率 +5%。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      effectText: "Umbral Darts damage +35%.",
      effectTextZhHant: "暗影飛鏢傷害 +35%。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: ["evo_umbral_tempest"],
  isUltimate: false,
};
