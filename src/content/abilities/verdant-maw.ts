/**
 * `verdant_maw` — the Thornback ultimate (`04` §3.2, `R-5.15`). Earth · summon ·
 * `manual`. Summons a guardian entity that cleaves for its lifetime: the `baseDamage` hit lands
 * on every hostile within `radiusM` of the cast point each `areaTickIntervalS`, for the summon's
 * `lifetimeS` (`DECISIONS.md` D-273). The guardian also taunts: an enemy within `radiusM` of it
 * chases it instead of the player for its lifetime. The taunt pulls enemy movement only; enemies
 * cannot damage the guardian (`DECISIONS.md` D-453).
 */

import type { AbilityDef } from "./types";
import type { EnemyDefId } from "@/core/ids";
import { ABILITY_LEVEL_MAX, ULTIMATE_COOLDOWN_S } from "./constants";

export const verdantMaw: AbilityDef = {
  id: "verdant_maw" as AbilityDef["id"],
  name: "Verdant Maw",
  description:
    "Ultimate (30 s cooldown). A maw devours the ground and spits out a thorned guardian that fights for 12 s.",
  nameZhHant: "青翠巨口",
  descriptionZhHant: "終極技（冷卻 30 秒）。巨口吞噬地面，吐出一名尖刺守護者，為你戰鬥 12 秒。",
  iconId: "ico_verdant_maw",
  element: "Earth",
  category: "summon",
  synergyTags: ["area", "sustain"],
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
  radiusM: 2.6,
  angleDeg: 45,
  areaDurationS: 0,
  areaTickIntervalS: 0.8,

  deliveryKind: "summon",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 0,
  lifetimeS: 3.0,

  baseDamage: 18,
  critEligible: false,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1],

  statusApplications: [],
  multiHitTicks: 1,
  multiHitIntervalS: 0,
  // The maw bursts out 0.9 s after the cast (R-5.19): its damage zone starts then.
  impactDelayS: 0.9,
  piercing: 0,
  projectileCount: 1,
  spreadJitterDeg: 2,
  bounceCount: 0,
  knockback: 0,
  stunChance: 0,
  chainCount: 0,
  chainRangeM: 0,

  summon: {
    summonEnemyDefId: "thorn_guardian" as EnemyDefId,
    count: 1,
    lifetimeS: 12,
    replacesOldest: true,
  },

  levelDescriptions: [],
  upgradeTrack: [],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: true,
};
