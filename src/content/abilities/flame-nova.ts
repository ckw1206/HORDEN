/**
 * `flame_nova` — pool ability, area (`04` §3.1 #4). Fire · aoe · cooldown.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const flameNova: AbilityDef = {
  id: "flame_nova" as AbilityDef["id"],
  name: "Flame Nova",
  description:
    "Bursts a ring of fire around the caster. Flames keep burning on the ground afterwards and hurt foes standing in them.",
  nameZhHant: "烈焰新星",
  descriptionZhHant: "在施法者周圍爆發一圈火焰，火焰會在地面持續燃燒，灼傷位於其中的敵人。",
  iconId: "ico_flame_nova",
  element: "Fire",
  category: "aoe",
  synergyTags: ["element:fire", "area", "dot"],
  rarity: "Common",

  trigger: "cooldown",
  cooldownS: 6.0,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "self_centered",
  targetFilter: "enemy",
  range: 0,
  requireLineOfSight: false,
  aimInherit: false,

  shape: "circle",
  radiusM: 6.0,
  angleDeg: 45,
  areaDurationS: 3.0,
  areaTickIntervalS: 2.0,
  lingerDamageMult: 0.04,

  deliveryKind: "aoe_burst",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 0,
  lifetimeS: 3.0,

  baseDamage: 26,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [{ kind: "Burn", chance: 0.6 }],
  multiHitTicks: 1,
  multiHitIntervalS: 0,
  impactDelayS: 0.15,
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
      effectText: "Flame Nova damage +20%.",
      effectTextZhHant: "烈焰新星傷害 +20%。",
    },
    { level: 3, radiusAdd: 1.0, effectText: "Radius +1 m.", effectTextZhHant: "半徑 +1 公尺。" },
    {
      level: 4,
      cooldownMult: 0.85,
      effectText: "Cooldown -15%.",
      effectTextZhHant: "冷卻時間 -15%。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      effectText: "Flame Nova damage +35%.",
      effectTextZhHant: "烈焰新星傷害 +35%。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
