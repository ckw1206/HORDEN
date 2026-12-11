/**
 * `cinder_bolt` — the Emberling starting ability (`04` §3.1 #1, `R-5.2`).
 * Fire · projectile · interval. A pure `AbilityDef` record: it drives behaviour
 * only through its `deliveryKind` (`"projectile"`), so it needs no code of its
 * own (`R-10.14`).
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const cinderBolt: AbilityDef = {
  id: "cinder_bolt" as AbilityDef["id"],
  name: "Cinder Bolt",
  description: "Hurls a burning spark at the nearest foe.",
  nameZhHant: "餘燼飛彈",
  descriptionZhHant: "朝最近的敵人投擲燃燒的火花。",
  iconId: "ico_cinder_bolt",
  element: "Fire",
  category: "projectile",
  synergyTags: ["element:fire", "dot"],
  rarity: "Common",

  trigger: "interval",
  attackIntervalS: 1.1,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "nearest",
  targetFilter: "enemy",
  range: 16,
  requireLineOfSight: false,
  aimInherit: false,

  shape: "point",
  radiusM: 0,
  angleDeg: 45,
  areaDurationS: 0,
  areaTickIntervalS: 0.5,

  deliveryKind: "projectile",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 14,
  lifetimeS: 3.0,

  baseDamage: 28,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [{ kind: "Burn", chance: 0.35 }],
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
      baseDamageMult: 1.2,
      effectText: "Cinder Bolt damage +20%.",
      effectTextZhHant: "餘燼飛彈傷害 +20%。",
    },
    {
      level: 3,
      statusChanceAdd: [0.15],
      effectText: "Burn chance +15%.",
      effectTextZhHant: "點燃機率 +15%。",
    },
    {
      level: 4,
      projectileCountAdd: 1,
      effectText: "Fires one extra bolt.",
      effectTextZhHant: "多發射一枚飛彈。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      piercingAdd: 1,
      statusChanceAdd: [0.15],
      effectText: "Max level: damage +35%, bolts pierce a foe and burn more often.",
      effectTextZhHant: "滿級：傷害 +35%，飛彈穿透一名敵人，燃燒機率提升。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: ["evo_inferno_maelstrom"],
  isUltimate: false,
};
