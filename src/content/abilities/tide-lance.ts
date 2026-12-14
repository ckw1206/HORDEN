/**
 * `tide_lance` — the Water line shot of the ability pool (`04` §3.1 #2, `R-5.2`).
 * Water · projectile · interval.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const tideLance: AbilityDef = {
  id: "tide_lance" as AbilityDef["id"],
  name: "Tide Lance",
  description:
    "Every 1.25 s, throws a water lance at the weakest foe within 15 m. It pierces 2 foes and can slow (40%).",
  nameZhHant: "潮汐之矛",
  descriptionZhHant:
    "每 1.25 秒向 15 公尺內最虛弱的敵人投出水之長矛，可穿透 2 名敵人，有 40% 機率減速。",
  iconId: "ico_tide_lance",
  element: "Water",
  category: "projectile",
  synergyTags: ["multiElement", "sustain"],
  rarity: "Common",

  trigger: "interval",
  attackIntervalS: 1.25,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "lowest_health",
  targetFilter: "enemy",
  range: 15,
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
  projectileSpeed: 12,
  lifetimeS: 3.0,

  baseDamage: 10,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [{ kind: "Slow", chance: 0.4, magnitudeOverride: 0.3 }],
  multiHitTicks: 1,
  multiHitIntervalS: 0,
  piercing: 2,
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
      effectText: "Tide Lance damage +20%.",
      effectTextZhHant: "潮汐之矛傷害 +20%。",
    },
    {
      level: 3,
      piercingAdd: 1,
      effectText: "Pierces one more foe.",
      effectTextZhHant: "多穿透一名敵人。",
    },
    {
      level: 4,
      statusChanceAdd: [0.15],
      effectText: "Slow chance +15%.",
      effectTextZhHant: "減速機率 +15%。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      effectText: "Tide Lance damage +35%.",
      effectTextZhHant: "潮汐之矛傷害 +35%。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: ["evo_deep_current"],
  isUltimate: false,
};
