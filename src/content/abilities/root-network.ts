/**
 * `root_network` — the evolution-exclusive output of `evo_root_network` (`04`
 * §9.7, `R-10.12`). `bramble_sweep` with the recipe's overrides applied: the
 * melee arc becomes a poisoning Earth ground zone dropped on the nearest pack.
 * Not a standard ability (`R-10.15`) and never offered as a `NewAbility`.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX_EVOLVED } from "./constants";

export const rootNetwork: AbilityDef = {
  id: "root_network" as AbilityDef["id"],
  name: "Root Network",
  description:
    "Thorned roots erupt under foes within 14 m (3.5 m radius) for 3 s and poison everything they grip.",
  nameZhHant: "根脈網",
  descriptionZhHant:
    "帶刺的根鬚在 14 公尺內的敵人腳下竄出（半徑 3.5 公尺），持續 3 秒，使被纏住的敵人中毒。",
  iconId: "ico_root_network",
  element: "Earth",
  category: "aoe",
  synergyTags: ["area", "sustain", "dot"],
  rarity: "Legendary",

  trigger: "interval",
  attackIntervalS: 1.4,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "ground_targeted",
  targetFilter: "enemy",
  range: 14,
  requireLineOfSight: false,
  aimInherit: false,

  shape: "circle",
  radiusM: 3.5,
  angleDeg: 70,
  areaDurationS: 3.0,
  areaTickIntervalS: 0.5,

  deliveryKind: "ground_zone",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 0,
  lifetimeS: 0,

  baseDamage: 4.5,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1, 1, 1, 1, 1],

  statusApplications: [{ kind: "Poison", chance: 1.0 }],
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
      effectText: "Root Network damage +20%.",
      effectTextZhHant: "根脈網傷害 +20%。",
    },
    {
      level: 3,
      radiusAdd: 0.75,
      effectText: "Root radius +0.75 m.",
      effectTextZhHant: "根鬚半徑 +0.75 公尺。",
    },
    {
      level: 4,
      areaDurationAddS: 1.0,
      effectText: "Roots last 1 s longer.",
      effectTextZhHant: "根鬚持續時間延長 1 秒。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      effectText: "Root Network damage +35%.",
      effectTextZhHant: "根脈網傷害 +35%。",
    },
    {
      level: 6,
      radiusAdd: 0.75,
      effectText: "Root radius +0.75 m.",
      effectTextZhHant: "根鬚半徑 +0.75 公尺。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX_EVOLVED,
  evolutionIngredientOf: [],
  isUltimate: false,
};
