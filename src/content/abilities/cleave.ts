/**
 * `cleave` — the Warrior's basic attack (`R-20.6`, `R-21.11`).
 * Physical · melee arc · interval.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const cleave: AbilityDef = {
  id: "cleave" as AbilityDef["id"],
  name: "Cleave",
  description: "Every second, swings a wide arc (120°) in front of you and knocks foes back.",
  nameZhHant: "劈斬",
  descriptionZhHant: "每秒在你前方揮出寬廣的弧形斬擊（120°），擊退敵人。",
  iconId: "ico_cleave",
  element: "Physical",
  category: "melee",
  synergyTags: ["element:physical", "area"],
  rarity: "Common",

  trigger: "interval",
  attackIntervalS: 1.0,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "directional",
  targetFilter: "enemy",
  range: 2.8,
  requireLineOfSight: false,
  aimInherit: true,

  shape: "arc",
  radiusM: 0,
  angleDeg: 120,
  areaDurationS: 0,
  areaTickIntervalS: 0.5,

  deliveryKind: "melee_arc",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 0,
  lifetimeS: 3.0,

  baseDamage: 28,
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
  knockback: 3,
  stunChance: 0,
  chainCount: 0,
  chainRangeM: 0,

  summon: null,

  levelDescriptions: [],
  upgradeTrack: [
    {
      level: 2,
      baseDamageMult: 1.2,
      effectText: "Cleave damage +20%.",
      effectTextZhHant: "劈斬傷害 +20%。",
    },
    { level: 3, angleDegAdd: 20, effectText: "Wider arc.", effectTextZhHant: "扇形角度更大。" },
    { level: 4, knockbackAdd: 1, effectText: "Knockback +1.", effectTextZhHant: "擊退 +1。" },
    {
      level: 5,
      baseDamageMult: 1.35,
      angleDegAdd: 60,
      rangeAdd: 0.8,
      knockbackAdd: 2,
      effectText:
        "Earthrend: damage +35%, a near-full 200° arc, 0.8 m more reach and a crushing knockback. The blade trails a golden shockwave.",
      effectTextZhHant:
        "裂地斬：傷害 +35%，弧形增至 200°，攻擊距離 +0.8 公尺，擊退大增；劍刃拖出金色震波。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
