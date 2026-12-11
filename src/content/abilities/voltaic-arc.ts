/**
 * `voltaic_arc` — pool ability, chain (`04` §3.1 #6). Lightning · chain ·
 * interval.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const voltaicArc: AbilityDef = {
  id: "voltaic_arc" as AbilityDef["id"],
  name: "Voltaic Arc",
  description:
    "Every 1.8 s, lightning hits the nearest foe, then jumps to up to 3 more foes within 5 m. It can shock (50%). At max level it hits every foe in range.",
  nameZhHant: "伏特電弧",
  descriptionZhHant:
    "每 1.8 秒以閃電擊中最近的敵人，再跳向 5 公尺內最多 3 名敵人，有 50% 機率電擊。滿級時擊中範圍內所有敵人。",
  iconId: "ico_voltaic_arc",
  element: "Lightning",
  category: "aoe",
  synergyTags: ["multiElement", "dot"],
  rarity: "Common",

  trigger: "interval",
  attackIntervalS: 1.8,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "nearest",
  targetFilter: "enemy",
  range: 13,
  requireLineOfSight: false,
  aimInherit: false,

  shape: "point",
  radiusM: 0,
  angleDeg: 45,
  areaDurationS: 0,
  areaTickIntervalS: 0.5,

  deliveryKind: "chain",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 0,
  lifetimeS: 3.0,

  baseDamage: 13,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [{ kind: "Shock", chance: 0.5 }],
  multiHitTicks: 1,
  multiHitIntervalS: 0,
  piercing: 0,
  projectileCount: 1,
  spreadJitterDeg: 2,
  bounceCount: 0,
  knockback: 0,
  stunChance: 0,
  chainCount: 3,
  chainRangeM: 5.0,

  summon: null,

  levelDescriptions: [],
  upgradeTrack: [
    {
      level: 2,
      baseDamageMult: 1.2,
      effectText: "Voltaic Arc damage +20%.",
      effectTextZhHant: "伏特電弧傷害 +20%。",
    },
    {
      level: 3,
      chainCountAdd: 1,
      effectText: "Chains to one more foe.",
      effectTextZhHant: "多連鎖一名敵人。",
    },
    {
      level: 4,
      chainRangeAddM: 1.5,
      effectText: "Chain range +1.5 m.",
      effectTextZhHant: "連鎖距離 +1.5 公尺。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      unlimitedTargets: true,
      effectText: "Damage +35%. The arc strikes every foe in range, with no limit on targets.",
      effectTextZhHant: "傷害 +35%。電弧擊中範圍內所有敵人，目標數量不再受限。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
