/**
 * `umbral_tempest` — the evolution-exclusive output of `evo_umbral_tempest`
 * (`04` §9.7, `R-10.12`). `umbral_darts` with the recipe's overrides applied:
 * the straight fan becomes homing, and every dart that lands applies
 * Vulnerability. Not a standard ability (`R-10.15`) and never offered as a
 * `NewAbility`.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX_EVOLVED } from "./constants";

export const umbralTempest: AbilityDef = {
  id: "umbral_tempest" as AbilityDef["id"],
  name: "Umbral Tempest",
  description:
    "Every 1.5 s, fires 3 homing shadow darts. Each foe they hit becomes Vulnerable and takes more damage.",
  nameZhHant: "暗影風暴",
  descriptionZhHant: "每 1.5 秒射出 3 枚追蹤暗影飛鏢，被擊中的敵人會陷入易傷，受到更多傷害。",
  iconId: "ico_umbral_tempest",
  element: "Shadow",
  category: "projectile",
  synergyTags: ["multiElement", "crit"],
  rarity: "Legendary",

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
  motion: "homing",
  homingTurnRateRadPerS: 3.0,
  ballistic: false,
  projectileSpeed: 18,
  lifetimeS: 3.0,

  baseDamage: 9,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1, 1, 1, 1, 1],

  statusApplications: [{ kind: "Vulnerability", chance: 1.0 }],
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
      effectText: "Umbral Tempest damage +15%.",
      effectTextZhHant: "暗影風暴傷害 +15%。",
    },
    {
      level: 3,
      projectileCountAdd: 1,
      effectText: "One more dart.",
      effectTextZhHant: "多一枚飛鏢。",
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
      effectText: "Umbral Tempest damage +35%.",
      effectTextZhHant: "暗影風暴傷害 +35%。",
    },
    {
      level: 6,
      projectileCountAdd: 1,
      effectText: "One more dart.",
      effectTextZhHant: "多一枚飛鏢。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX_EVOLVED,
  evolutionIngredientOf: [],
  isUltimate: false,
};
