/**
 * `deep_current` — the evolution-exclusive output of `evo_deep_current` (`04`
 * §9.7, `R-10.12`). `tide_lance` with the recipe's overrides applied: the
 * piercing line shot becomes a slowing tide that follows the caster.
 * Not a standard ability (`R-10.15`) and never offered as a `NewAbility`.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX_EVOLVED } from "./constants";

export const deepCurrent: AbilityDef = {
  id: "deep_current" as AbilityDef["id"],
  name: "Deep Current",
  description: "A cold undertow (5 m radius) circles you and slows every foe inside it by 30%.",
  nameZhHant: "深流",
  descriptionZhHant: "半徑 5 公尺的冰冷暗流環繞你，使範圍內的敵人減速 30%。",
  iconId: "ico_deep_current",
  element: "Water",
  category: "aoe",
  synergyTags: ["multiElement", "sustain", "area"],
  rarity: "Legendary",

  trigger: "interval",
  attackIntervalS: 1.25,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "self_centered",
  targetFilter: "enemy",
  range: 5.0,
  requireLineOfSight: false,
  aimInherit: false,

  shape: "circle",
  radiusM: 5.0,
  angleDeg: 45,
  areaDurationS: 4.0,
  areaTickIntervalS: 0.5,

  deliveryKind: "aura",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 0,
  lifetimeS: 0,

  baseDamage: 2.5,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1, 1, 1, 1, 1],

  statusApplications: [{ kind: "Slow", chance: 1.0, magnitudeOverride: 0.3 }],
  multiHitTicks: 1,
  multiHitIntervalS: 0,
  piercing: 0,
  projectileCount: 1,
  spreadJitterDeg: 0,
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
      effectText: "Deep Current damage +20%.",
      effectTextZhHant: "深流傷害 +20%。",
    },
    {
      level: 3,
      radiusAdd: 1.0,
      effectText: "Current radius +1.0 m.",
      effectTextZhHant: "暗流半徑 +1.0 公尺。",
    },
    {
      level: 4,
      baseDamageMult: 1.2,
      effectText: "Deep Current damage +20%.",
      effectTextZhHant: "深流傷害 +20%。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      effectText: "Deep Current damage +35%.",
      effectTextZhHant: "深流傷害 +35%。",
    },
    {
      level: 6,
      radiusAdd: 1.0,
      effectText: "Current radius +1.0 m.",
      effectTextZhHant: "暗流半徑 +1.0 公尺。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX_EVOLVED,
  evolutionIngredientOf: [],
  isUltimate: false,
};
