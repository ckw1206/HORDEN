/**
 * `glacial_bloom` — class-pool ability of the Mage (`R-21.1`, `R-21.11`).
 * Water · ground_zone · cooldown.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const glacialBloom: AbilityDef = {
  id: "glacial_bloom" as AbilityDef["id"],
  name: "Glacial Bloom",
  description:
    "Every 8 s, ice blooms for 2 s on foes within 15 m (5 m radius). It slows them and can freeze (25%).",
  nameZhHant: "冰川綻放",
  descriptionZhHant:
    "每 8 秒在 15 公尺內的敵群上綻放冰花，持續 2 秒（半徑 5 公尺），使敵人減速，有 25% 機率凍結。",
  iconId: "ico_glacial_bloom",
  element: "Water",
  category: "aoe",
  synergyTags: ["area", "element:water"],
  rarity: "Rare",

  trigger: "cooldown",
  cooldownS: 8.0,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "ground_targeted",
  targetFilter: "enemy",
  range: 15,
  requireLineOfSight: false,
  aimInherit: false,

  shape: "circle",
  radiusM: 5.0,
  angleDeg: 45,
  areaDurationS: 2.0,
  areaTickIntervalS: 0.5,

  deliveryKind: "ground_zone",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 0,
  lifetimeS: 3.0,

  baseDamage: 18,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [
    { kind: "Freeze", chance: 0.25 },
    { kind: "Slow", chance: 0.8 },
  ],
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
      effectText: "Glacial Bloom damage +20%.",
      effectTextZhHant: "冰川綻放傷害 +20%。",
    },
    {
      level: 3,
      radiusAdd: 1.0,
      effectText: "Radius +1 m.",
      effectTextZhHant: "半徑 +1 公尺。",
    },
    {
      level: 4,
      statusChanceAdd: [0.1, 0],
      effectText: "Freeze chance +10%.",
      effectTextZhHant: "凍結機率 +10%。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      radiusAdd: 2.0,
      areaDurationAddS: 1.5,
      statusChanceAdd: [0.15, 0.15],
      effectText:
        "Max level: damage +35%, a wider bloom that lingers 1.5 s longer and freezes more often.",
      effectTextZhHant: "滿級：傷害 +35%，冰花範圍更廣、多持續 1.5 秒，凍結機率提升。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
