/**
 * `sundering_arc` — the Warrior's ultimate (`R-21.1`, `R-21.11`, `R-5.15`).
 * Physical · cone burst · `manual`.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX, ULTIMATE_COOLDOWN_S } from "./constants";

export const sunderingArc: AbilityDef = {
  id: "sundering_arc" as AbilityDef["id"],
  name: "Sundering Arc",
  description:
    "Ultimate (30 s cooldown). A huge crescent sweeps 8 m ahead (140°), hurls foes back and may stun them (50%).",
  nameZhHant: "裂地弧斬",
  descriptionZhHant:
    "終極技（冷卻 30 秒）。巨大的弧斬橫掃前方 8 公尺（140°），擊退敵人，有 50% 機率暈眩。",
  iconId: "ico_sundering_arc",
  element: "Physical",
  category: "aoe",
  synergyTags: ["element:physical", "area"],
  rarity: "Legendary",

  trigger: "manual",
  ultimateCooldownS: ULTIMATE_COOLDOWN_S,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "self_centered",
  targetFilter: "enemy",
  range: 8,
  requireLineOfSight: false,
  aimInherit: true,

  shape: "cone",
  radiusM: 8,
  angleDeg: 140,
  areaDurationS: 0,
  areaTickIntervalS: 0.5,

  deliveryKind: "aoe_burst",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 0,
  lifetimeS: 3.0,

  baseDamage: 120,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1],

  statusApplications: [],
  multiHitTicks: 1,
  multiHitIntervalS: 0,
  // The crescents land 0.7 s after the cast (R-5.19; the presentation's cast + sweep).
  impactDelayS: 0.7,
  piercing: 0,
  projectileCount: 1,
  spreadJitterDeg: 2,
  bounceCount: 0,
  knockback: 6,
  stunChance: 0.5,
  chainCount: 0,
  chainRangeM: 0,

  summon: null,

  levelDescriptions: [],
  upgradeTrack: [],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: true,
};
