/**
 * `flame_nova` — pool ability, area (`04` §3.1 #4). Fire · aoe · cooldown.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const flameNova: AbilityDef = {
  id: "flame_nova" as AbilityDef["id"],
  name: "Flame Nova",
  description: "Bursts a ring of fire around the caster.",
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
  areaDurationS: 0,
  areaTickIntervalS: 0.5,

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
    { level: 2, baseDamageMult: 1.2, effectText: "Flame Nova damage +20%." },
    { level: 3, radiusAdd: 1.0, effectText: "Radius +1 m." },
    { level: 4, cooldownMult: 0.85, effectText: "Cooldown -15%." },
    { level: 5, baseDamageMult: 1.35, effectText: "Flame Nova damage +35%." },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
