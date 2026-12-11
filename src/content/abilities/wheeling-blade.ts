/**
 * `wheeling_blade` — class-pool ability of the Warrior (`R-21.1`, `R-21.11`).
 * Physical · projectile · cooldown.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const wheelingBlade: AbilityDef = {
  id: "wheeling_blade" as AbilityDef["id"],
  name: "Wheeling Blade",
  description:
    "Every 3 s, throws a blade up to 10 m ahead. It turns back and cuts foes again on the way home.",
  nameZhHant: "迴旋刃",
  descriptionZhHant: "每 3 秒向前擲出刃片（最遠 10 公尺），折返時會再次切割敵人。",
  iconId: "ico_wheeling_blade",
  element: "Physical",
  category: "projectile",
  synergyTags: ["element:physical"],
  rarity: "Rare",

  trigger: "cooldown",
  cooldownS: 3.0,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "directional",
  targetFilter: "enemy",
  range: 10,
  requireLineOfSight: false,
  aimInherit: true,

  shape: "point",
  radiusM: 0,
  angleDeg: 45,
  areaDurationS: 0,
  areaTickIntervalS: 0.5,

  deliveryKind: "projectile",
  motion: "returning",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 16,
  lifetimeS: 3.0,

  baseDamage: 15,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [],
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
      effectText: "Wheeling Blade damage +20%.",
      effectTextZhHant: "迴旋刃傷害 +20%。",
    },
    {
      level: 3,
      rangeAdd: 2,
      effectText: "Flies 2 m farther.",
      effectTextZhHant: "飛行距離增加 2 公尺。",
    },
    {
      level: 4,
      projectileCountAdd: 1,
      effectText: "One more blade.",
      effectTextZhHant: "多一把刃片。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      projectileCountAdd: 2,
      piercingAdd: 3,
      effectText:
        "Razor Orbit: damage +35%, two more blades and each cuts through 3 more foes. The blades blaze with a golden halo.",
      effectTextZhHant: "利刃環繞：傷害 +35%，多兩把刃片，每把多穿透 3 名敵人；刃片帶著金色光環。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
