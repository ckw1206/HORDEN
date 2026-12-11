/**
 * `thornstorm_flurry` — class-pool ability of the Warrior (`R-21.1`, `R-21.11`).
 * Physical · melee_arc · cooldown.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const thornstormFlurry: AbilityDef = {
  id: "thornstorm_flurry" as AbilityDef["id"],
  name: "Thornstorm Flurry",
  description: "Every 4 s, four quick cuts hit the foes in front of you and knock them back.",
  nameZhHant: "棘嵐連斬",
  descriptionZhHant: "每 4 秒向你前方連斬 4 次，擊退敵人。",
  iconId: "ico_thornstorm_flurry",
  element: "Physical",
  category: "melee",
  synergyTags: ["area", "element:physical"],
  rarity: "Rare",

  trigger: "cooldown",
  cooldownS: 4.0,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "directional",
  targetFilter: "enemy",
  range: 3.0,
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

  baseDamage: 12,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [],
  multiHitTicks: 4,
  multiHitIntervalS: 0.12,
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
      effectText: "Thornstorm Flurry damage +20%.",
      effectTextZhHant: "棘嵐連斬傷害 +20%。",
    },
    {
      level: 3,
      multiHitTicksAdd: 1,
      effectText: "One more cut.",
      effectTextZhHant: "多一次斬擊。",
    },
    {
      level: 4,
      angleDegAdd: 20,
      effectText: "Wider arc.",
      effectTextZhHant: "扇形角度更大。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      multiHitTicksAdd: 2,
      angleDegAdd: 100,
      rangeAdd: 0.8,
      effectText:
        "Thorn Cyclone: damage +35%, two more cuts, a 140° wider sweep and 0.8 m more reach. A spinning ring of thorns follows each cut.",
      effectTextZhHant:
        "棘刺旋風：傷害 +35%，多兩次斬擊，掃擊範圍再增加 100°，攻擊距離 +0.8 公尺；每次斬擊帶出旋轉的棘環。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
