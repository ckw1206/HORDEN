/**
 * `bulwark_tide` — the Aquafin ultimate (`04` §3.2, `R-5.15`). Water · aura ·
 * `manual`. A slow aura around the player for its duration. `04` §3.2 also
 * names a shield, which is not built: no rule or design value gives its amount
 * or duration (`DECISIONS.md` D-150 (2), D-454).
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX, ULTIMATE_COOLDOWN_S } from "./constants";

export const bulwarkTide: AbilityDef = {
  id: "bulwark_tide" as AbilityDef["id"],
  name: "Bulwark Tide",
  description: "Wreathes the caster in a slowing tide for four seconds.",
  nameZhHant: "壁壘之潮",
  descriptionZhHant: "以減速潮流環繞施法者四秒。",
  iconId: "ico_bulwark_tide",
  element: "Water",
  category: "defensive",
  synergyTags: ["multiElement", "sustain"],
  rarity: "Legendary",

  trigger: "manual",
  ultimateCooldownS: ULTIMATE_COOLDOWN_S,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "self_centered",
  targetFilter: "enemy",
  range: 5,
  requireLineOfSight: false,
  aimInherit: false,

  shape: "sphere",
  radiusM: 5,
  angleDeg: 45,
  areaDurationS: 4,
  areaTickIntervalS: 0.5,

  deliveryKind: "aura",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 0,
  lifetimeS: 3.0,

  baseDamage: 0,
  critEligible: false,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1],

  statusApplications: [{ kind: "Slow", chance: 1.0, magnitudeOverride: 0.3 }],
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
  upgradeTrack: [],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: true,
};
