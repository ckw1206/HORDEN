/**
 * `cleaving_wave` — class-pool ability of the Warrior (`R-21.1`, `R-21.11`).
 * Physical · projectile · cooldown.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const cleavingWave: AbilityDef = {
  id: "cleaving_wave" as AbilityDef["id"],
  name: "Cleaving Wave",
  description: "Every 3.5 s, three waves of force fan out ahead. Each pierces up to 4 foes.",
  nameZhHant: "劈浪劍氣",
  descriptionZhHant: "每 3.5 秒向前扇形劈出 3 道劍氣，每道最多穿透 4 名敵人。",
  iconId: "ico_cleaving_wave",
  element: "Physical",
  category: "projectile",
  synergyTags: ["element:physical"],
  rarity: "Rare",

  trigger: "cooldown",
  cooldownS: 3.5,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "directional",
  targetFilter: "enemy",
  range: 14,
  requireLineOfSight: false,
  aimInherit: true,

  shape: "point",
  radiusM: 0,
  angleDeg: 45,
  areaDurationS: 0,
  areaTickIntervalS: 0.5,

  deliveryKind: "projectile",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 20,
  lifetimeS: 3.0,

  baseDamage: 22,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [],
  multiHitTicks: 1,
  multiHitIntervalS: 0,
  piercing: 4,
  projectileCount: 3,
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
      effectText: "Cleaving Wave damage +20%.",
      effectTextZhHant: "劈浪劍氣傷害 +20%。",
    },
    {
      level: 3,
      piercingAdd: 2,
      effectText: "Pierces two more foes.",
      effectTextZhHant: "多穿透兩名敵人。",
    },
    {
      level: 4,
      projectileCountAdd: 2,
      effectText: "Two more waves.",
      effectTextZhHant: "多兩道劍氣。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      piercingAdd: 6,
      rangeAdd: 4,
      effectText:
        "Seismic Crescent: damage +35%, pierces 6 more foes and flies 4 m farther. The waves grow into giant golden crescents.",
      effectTextZhHant:
        "震地月刃：傷害 +35%，多穿透 6 名敵人，飛行距離 +4 公尺；劍氣化為巨大的金色月刃。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
