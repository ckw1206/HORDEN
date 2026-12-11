/**
 * `pyre_cataclysm` — the Emberling ultimate (`04` §3.2, `R-5.15`). Fire · aoe ·
 * `manual`. `isUltimate: true` and `trigger: "manual"` are what make it the
 * creature's single ultimate slot occupant (`R-5.1`).
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX, ULTIMATE_COOLDOWN_S } from "./constants";

export const pyreCataclysm: AbilityDef = {
  id: "pyre_cataclysm" as AbilityDef["id"],
  name: "Pyre Cataclysm",
  description:
    "Ultimate (30 s cooldown). Three waves of fire sweep 10 m around you and burn every foe.",
  nameZhHant: "焚天浩劫",
  descriptionZhHant: "終極技（冷卻 30 秒）。三道火浪橫掃你周圍 10 公尺，點燃所有敵人。",
  iconId: "ico_pyre_cataclysm",
  element: "Fire",
  category: "aoe",
  synergyTags: ["element:fire", "area"],
  rarity: "Legendary",

  trigger: "manual",
  ultimateCooldownS: ULTIMATE_COOLDOWN_S,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "self_centered",
  targetFilter: "enemy",
  range: 10,
  requireLineOfSight: false,
  aimInherit: false,

  shape: "circle",
  radiusM: 10,
  angleDeg: 45,
  areaDurationS: 0,
  areaTickIntervalS: 0.5,

  deliveryKind: "aoe_burst",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 0,
  lifetimeS: 3.0,

  baseDamage: 40,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1],

  statusApplications: [{ kind: "Burn", chance: 1.0 }],
  multiHitTicks: 3,
  multiHitIntervalS: 0.4,
  // The meteor lands 1.4 s after the cast (R-5.19; the presentation's cast + fall, `render/effects/ult-data`).
  impactDelayS: 1.4,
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
