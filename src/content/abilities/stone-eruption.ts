/**
 * `stone_eruption` — pool ability, ground area (`04` §3.1 #7). Earth · aoe ·
 * cooldown.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const stoneEruption: AbilityDef = {
  id: "stone_eruption" as AbilityDef["id"],
  name: "Stone Eruption",
  description: "Ruptures the ground into a lingering field of stone.",
  nameZhHant: "岩石爆發",
  descriptionZhHant: "使地面破裂，形成一片岩石殘留領域。",
  iconId: "ico_stone_eruption",
  element: "Earth",
  category: "aoe",
  synergyTags: ["area", "dot"],
  rarity: "Common",

  trigger: "cooldown",
  cooldownS: 7.0,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "ground_targeted",
  targetFilter: "enemy",
  range: 14,
  requireLineOfSight: false,
  aimInherit: false,

  shape: "circle",
  radiusM: 3.5,
  angleDeg: 45,
  areaDurationS: 3.0,
  areaTickIntervalS: 0.5,

  deliveryKind: "ground_zone",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 0,
  lifetimeS: 3.0,

  baseDamage: 7,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [{ kind: "Slow", chance: 0.3 }],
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
      effectText: "Stone Eruption tick damage +20%.",
      effectTextZhHant: "岩石爆發每跳傷害 +20%。",
    },
    {
      level: 3,
      radiusAdd: 0.75,
      effectText: "Radius +0.75 m.",
      effectTextZhHant: "半徑 +0.75 公尺。",
    },
    {
      level: 4,
      areaDurationAddS: 1.0,
      effectText: "Lingering field lasts 1 s longer.",
      effectTextZhHant: "殘留領域持續時間延長 1 秒。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      effectText: "Stone Eruption tick damage +35%.",
      effectTextZhHant: "岩石爆發每跳傷害 +35%。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
