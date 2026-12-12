/**
 * `creeping_blight` — class-pool ability of the Mage (`R-21.1`, `R-21.11`).
 * Earth · projectile · interval.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const creepingBlight: AbilityDef = {
  id: "creeping_blight" as AbilityDef["id"],
  name: "Creeping Blight",
  description:
    "Every 1.8 s, a homing spore poisons the nearest foe. When it dies, the poison spreads to nearby foes.",
  nameZhHant: "蔓延枯萎",
  descriptionZhHant:
    "每 1.8 秒射出追蹤孢子使最近的敵人中毒；該敵人死亡時，毒素會蔓延到附近的敵人。",
  iconId: "ico_creeping_blight",
  element: "Earth",
  category: "projectile",
  synergyTags: ["element:earth", "dot"],
  rarity: "Rare",

  trigger: "interval",
  attackIntervalS: 1.8,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "nearest",
  targetFilter: "enemy",
  range: 15,
  requireLineOfSight: false,
  aimInherit: false,

  shape: "point",
  radiusM: 0,
  angleDeg: 45,
  areaDurationS: 0,
  areaTickIntervalS: 0.5,

  deliveryKind: "projectile",
  motion: "homing",
  homingTurnRateRadPerS: 3.5,
  ballistic: false,
  projectileSpeed: 14,
  lifetimeS: 3.0,

  baseDamage: 8,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [{ kind: "Poison", chance: 1.0, contagion: true }],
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
      baseDamageMult: 1.05,
      effectText: "Creeping Blight damage +5%.",
      effectTextZhHant: "蔓延枯萎傷害 +5%。",
    },
    {
      level: 3,
      projectileCountAdd: 1,
      effectText: "Looses one more spore.",
      effectTextZhHant: "多射出一顆孢子。",
    },
    {
      level: 4,
      attackIntervalMult: 0.85,
      effectText: "Casts 15% faster.",
      effectTextZhHant: "施放速度加快 15%。",
    },
    {
      level: 5,
      baseDamageMult: 1.0,
      piercingAdd: 1,
      effectText:
        "Plague Bloom: each spore passes through 1 more foe, poisoning both. A halo of golden pollen blooms around it.",
      effectTextZhHant: "瘟疫綻放：每顆孢子額外穿透 1 名敵人，使兩者都中毒，周身綻放金色花粉光環。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
