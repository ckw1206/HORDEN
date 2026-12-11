/**
 * `thunderfall` — pool ability, sky strike. Lightning · aoe · cooldown. The Mage's 雷電術: lightning
 * drops from the sky on the nearest foes. Early levels strike a few single foes; at the maximum
 * level each bolt becomes a wide storm circle that hits every foe inside it (no target cap).
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const thunderfall: AbilityDef = {
  id: "thunderfall" as AbilityDef["id"],
  name: "Thunderfall",
  description: "Calls lightning down from the sky on the nearest foes.",
  nameZhHant: "雷電術",
  descriptionZhHant: "從天空召下閃電，轟擊最近的敵人。",
  iconId: "ico_thunderfall",
  element: "Lightning",
  category: "aoe",
  synergyTags: ["element:lightning", "area", "multiElement"],
  rarity: "Epic",

  trigger: "cooldown",
  cooldownS: 5.0,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "nearest",
  targetFilter: "enemy",
  range: 15,
  requireLineOfSight: false,
  aimInherit: false,

  shape: "circle",
  radiusM: 1.8,
  angleDeg: 45,
  areaDurationS: 0,
  areaTickIntervalS: 0.5,

  deliveryKind: "sky_strike",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 0,
  lifetimeS: 3.0,

  baseDamage: 30,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [{ kind: "Shock", chance: 0.4 }],
  multiHitTicks: 1,
  multiHitIntervalS: 0,
  // The bolt falls this long before it lands, so damage, shock and hit flash land on the strike.
  impactDelayS: 0.3,
  piercing: 0,
  projectileCount: 1,
  spreadJitterDeg: 2,
  bounceCount: 0,
  knockback: 0,
  stunChance: 0,
  chainCount: 0,
  chainRangeM: 0,

  // Gap between one bolt landing and the next, seconds.
  lineStepS: 0.12,

  summon: null,

  levelDescriptions: [],
  upgradeTrack: [
    {
      level: 2,
      baseDamageMult: 1.2,
      effectText: "Thunderfall damage +20%.",
      effectTextZhHant: "雷電術傷害 +20%。",
    },
    {
      level: 3,
      projectileCountAdd: 1,
      effectText: "Strikes one more foe.",
      effectTextZhHant: "多轟擊一名敵人。",
    },
    {
      level: 4,
      cooldownMult: 0.85,
      effectText: "Cooldown -15%.",
      effectTextZhHant: "冷卻時間 -15%。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      radiusAdd: 4.2,
      projectileCountAdd: 1,
      effectText:
        "Max level: a third bolt, and every bolt becomes a storm circle that hits every foe inside it.",
      effectTextZhHant: "滿級：多一道閃電，每道閃電化為雷暴範圍，命中範圍內所有敵人。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
