/**
 * `cinder_bolt` — Blaze Pillar, the Fire projectile of the ability pool (`04` §3.1 #1, `R-5.2`):
 * a fast column of flame jetted at the target (D-709; the id stays, so saves and hashes keep it).
 * Fire · projectile · interval. A pure `AbilityDef` record: it drives behaviour
 * only through its `deliveryKind` (`"projectile"`), so it needs no code of its
 * own (`R-10.14`).
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const cinderBolt: AbilityDef = {
  id: "cinder_bolt" as AbilityDef["id"],
  name: "Blaze Pillar",
  description:
    "Every 1.1 s, jets a fast column of flame at the nearest foe within 16 m. It can burn (35%).",
  nameZhHant: "烈焰火柱",
  descriptionZhHant: "每 1.1 秒向 16 公尺內最近的敵人射出一道疾速火柱，有 35% 機率點燃。",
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
      baseDamageMult: 1.05,
      effectText: "Blaze Pillar damage +5%.",
      effectTextZhHant: "烈焰火柱傷害 +5%。",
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
      effectText: "Jets one extra pillar.",
      effectTextZhHant: "多射出一道火柱。",
    },
    {
      level: 5,
      baseDamageMult: 1.1,
      knockbackAdd: 1,
      effectText:
        "Pyre Lance: damage +10% and the pillar knocks foes back. It trails a golden flame lance.",
      effectTextZhHant: "烈焰長矛：傷害 +10%，火柱會擊退敵人，並拖著金色火焰。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: ["evo_inferno_maelstrom"],
  isUltimate: false,
};
