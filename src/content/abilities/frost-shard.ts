/**
 * `frost_shard` — pool ability, control (`04` §3.1 #5). Water · projectile ·
 * interval, homing.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const frostShard: AbilityDef = {
  id: "frost_shard" as AbilityDef["id"],
  name: "Frost Shard",
  description: "Every 1.6 s, fires a homing ice shard at the nearest foe. It can freeze (20%).",
  nameZhHant: "冰霜碎片",
  descriptionZhHant: "每 1.6 秒向最近的敵人射出一枚追蹤冰片，有 20% 機率凍結。",
  iconId: "ico_frost_shard",
  element: "Water",
  category: "projectile",
  synergyTags: ["multiElement", "sustain"],
  rarity: "Common",

  trigger: "interval",
  attackIntervalS: 1.6,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "nearest",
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
  motion: "homing",
  homingTurnRateRadPerS: 3.5,
  ballistic: false,
  projectileSpeed: 11,
  lifetimeS: 3.0,

  baseDamage: 15,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [{ kind: "Freeze", chance: 0.2 }],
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
      baseDamageMult: 1.05,
      effectText: "Frost Shard damage +5%.",
      effectTextZhHant: "冰霜碎片傷害 +5%。",
    },
    {
      level: 3,
      statusChanceAdd: [0.1],
      effectText: "Freeze chance +10%.",
      effectTextZhHant: "凍結機率 +10%。",
    },
    {
      level: 4,
      projectileCountAdd: 1,
      effectText: "One more Frost Shard.",
      effectTextZhHant: "多一枚冰霜碎片。",
    },
    {
      level: 5,
      baseDamageMult: 1.0,
      bounceCountAdd: 1,
      statusChanceAdd: [0.1],
      effectText:
        "Glacial Ricochet: freeze chance +10%, and each shard ricochets to 1 more foe. Golden ice circles it.",
      effectTextZhHant: "冰川折射：凍結機率 +10%，每枚冰片可再彈射到 1 名敵人，周身環繞金色冰晶。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
