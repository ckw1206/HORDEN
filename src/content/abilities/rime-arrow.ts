/**
 * `rime_arrow` — class-pool ability of the Archer (`R-21.1`, `R-21.11`).
 * Water · projectile · interval.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const rimeArrow: AbilityDef = {
  id: "rime_arrow" as AbilityDef["id"],
  name: "Rime Arrow",
  description: "A frost-tipped arrow that can freeze and slow its mark.",
  nameZhHant: "霜凝箭",
  descriptionZhHant: "帶著霜寒的箭矢，可凍結並減速目標。",
  iconId: "ico_rime_arrow",
  element: "Water",
  category: "projectile",
  synergyTags: ["element:water"],
  rarity: "Rare",

  trigger: "interval",
  attackIntervalS: 1.4,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "nearest",
  targetFilter: "enemy",
  range: 18,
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
  projectileSpeed: 30,
  lifetimeS: 3.0,

  baseDamage: 11,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [
    { kind: "Freeze", chance: 0.2 },
    { kind: "Slow", chance: 0.5 },
  ],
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
      effectText: "Rime Arrow damage +20%.",
      effectTextZhHant: "霜凝箭傷害 +20%。",
    },
    {
      level: 3,
      statusChanceAdd: [0.15, 0],
      effectText: "Freeze chance +15%.",
      effectTextZhHant: "凍結機率 +15%。",
    },
    {
      level: 4,
      projectileCountAdd: 1,
      effectText: "Looses one more arrow.",
      effectTextZhHant: "多射出一支箭。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      effectText: "Rime Arrow damage +35%.",
      effectTextZhHant: "霜凝箭傷害 +35%。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
