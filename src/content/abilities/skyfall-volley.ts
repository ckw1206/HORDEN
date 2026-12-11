/**
 * `skyfall_volley` — class-pool ability of the Archer (`R-21.1`, `R-21.11`).
 * Physical · ground_zone · cooldown.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const skyfallVolley: AbilityDef = {
  id: "skyfall_volley" as AbilityDef["id"],
  name: "Skyfall Volley",
  description:
    "Every 7 s, arrows rain for 1.5 s on the thickest cluster of foes within 16 m (4.5 m radius).",
  nameZhHant: "天墜箭雨",
  descriptionZhHant: "每 7 秒在 16 公尺內敵人最密集處降下箭雨，持續 1.5 秒（半徑 4.5 公尺）。",
  iconId: "ico_skyfall_volley",
  element: "Physical",
  category: "aoe",
  synergyTags: ["area", "element:physical"],
  rarity: "Rare",

  trigger: "cooldown",
  cooldownS: 7.0,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "ground_targeted",
  targetFilter: "enemy",
  range: 16,
  requireLineOfSight: false,
  aimInherit: false,

  shape: "circle",
  radiusM: 4.5,
  angleDeg: 45,
  areaDurationS: 1.5,
  areaTickIntervalS: 0.25,

  deliveryKind: "ground_zone",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 0,
  lifetimeS: 3.0,

  baseDamage: 5,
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
      effectText: "Skyfall Volley damage +20%.",
      effectTextZhHant: "天墜箭雨傷害 +20%。",
    },
    {
      level: 3,
      radiusAdd: 1.0,
      effectText: "Radius +1 m.",
      effectTextZhHant: "半徑 +1 公尺。",
    },
    {
      level: 4,
      areaDurationAddS: 0.5,
      effectText: "Lasts 0.5 s longer.",
      effectTextZhHant: "持續時間延長 0.5 秒。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      radiusAdd: 1.5,
      areaDurationAddS: 1.0,
      effectText:
        "Arrowstorm: damage +35%, radius +1.5 m and 1 s longer. A dense golden barrage darkens the sky over the zone.",
      effectTextZhHant:
        "箭雨風暴：傷害 +35%，半徑 +1.5 公尺，持續時間 +1 秒；密集的金色箭幕落在範圍內。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
