/**
 * `venom_arrow` — class-pool ability of the Archer (`R-21.1`, `R-21.11`).
 * Earth · projectile · interval.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const venomArrow: AbilityDef = {
  id: "venom_arrow" as AbilityDef["id"],
  name: "Blightfletch Arrow",
  description: "An arrow tipped with blight that poisons its mark.",
  nameZhHant: "枯羽箭",
  descriptionZhHant: "塗上枯萎毒素的箭矢，使目標中毒。",
  iconId: "ico_venom_arrow",
  element: "Earth",
  category: "projectile",
  synergyTags: ["element:earth", "dot"],
  rarity: "Rare",

  trigger: "interval",
  attackIntervalS: 1.5,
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

  baseDamage: 8,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [{ kind: "Poison", chance: 0.6 }],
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
      effectText: "Blightfletch Arrow damage +20%.",
      effectTextZhHant: "枯羽箭傷害 +20%。",
    },
    {
      level: 3,
      statusChanceAdd: [0.15],
      effectText: "Poison chance +15%.",
      effectTextZhHant: "中毒機率 +15%。",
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
      effectText: "Blightfletch Arrow damage +35%.",
      effectTextZhHant: "枯羽箭傷害 +35%。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
