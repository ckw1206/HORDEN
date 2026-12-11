/**
 * `quickening_gale` — the Archer's ultimate (`R-21.1`, `R-21.9`, `R-21.11`, `R-5.15`).
 * Self buff · `manual`.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX, ULTIMATE_COOLDOWN_S } from "./constants";

export const quickeningGale: AbilityDef = {
  id: "quickening_gale" as AbilityDef["id"],
  name: "Quickening Gale",
  description:
    "Ultimate (30 s cooldown). For 6 s: +60% basic attack speed, +15% move speed and +15% dodge chance.",
  nameZhHant: "迅流疾風",
  descriptionZhHant:
    "終極技（冷卻 30 秒）。6 秒內：普通攻擊速度 +60%、移動速度 +15%、閃避率 +15%。",
  iconId: "ico_quickening_gale",
  element: "Physical",
  category: "defensive",
  synergyTags: ["mobility"],
  rarity: "Legendary",

  trigger: "manual",
  ultimateCooldownS: ULTIMATE_COOLDOWN_S,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "self_centered",
  targetFilter: "enemy",
  range: 0,
  requireLineOfSight: false,
  aimInherit: false,

  shape: "point",
  radiusM: 0,
  angleDeg: 45,
  areaDurationS: 0,
  areaTickIntervalS: 0.5,

  deliveryKind: "self_buff",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 0,
  lifetimeS: 3.0,

  baseDamage: 0,
  critEligible: false,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1],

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

  buffEntries: [
    { stat: "basicAttackSpeedPct", mode: "pct", value: 0.6 },
    { stat: "moveSpeedPct", mode: "pct", value: 0.15 },
    { stat: "evadeChance", mode: "flat", value: 0.15 },
  ],
  buffDurationS: 6,

  levelDescriptions: [],
  upgradeTrack: [],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: true,
};
