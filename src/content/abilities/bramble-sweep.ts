/**
 * `bramble_sweep` — the melee sweep of the ability pool (`04` §3.1 #3, `R-5.2`).
 * Physical · melee · interval.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const brambleSweep: AbilityDef = {
  id: "bramble_sweep" as AbilityDef["id"],
  name: "Bramble Sweep",
  description:
    "Every 1.4 s, sweeps a thorny arc in front of you. It knocks foes back and can stun (25%).",
  nameZhHant: "荊棘橫掃",
  descriptionZhHant: "每 1.4 秒在你前方掃出一道尖刺扇形，擊退敵人，有 25% 機率暈眩。",
  iconId: "ico_bramble_sweep",
  element: "Physical",
  category: "melee",
  synergyTags: ["area", "sustain"],
  rarity: "Common",

  trigger: "interval",
  attackIntervalS: 1.4,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "directional",
  targetFilter: "enemy",
  range: 2.6,
  requireLineOfSight: false,
  aimInherit: true,

  shape: "arc",
  radiusM: 0,
  angleDeg: 70,
  areaDurationS: 0,
  areaTickIntervalS: 0.5,

  deliveryKind: "melee_arc",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 0,
  lifetimeS: 3.0,

  baseDamage: 18,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.25, 1.25, 1.25, 1.75],

  statusApplications: [],
  multiHitTicks: 1,
  multiHitIntervalS: 0,
  piercing: 0,
  projectileCount: 1,
  spreadJitterDeg: 2,
  bounceCount: 0,
  knockback: 6.0,
  stunChance: 0.25,
  chainCount: 0,
  chainRangeM: 0,

  summon: null,

  levelDescriptions: [],
  upgradeTrack: [
    {
      level: 2,
      baseDamageMult: 1.25,
      effectText: "Bramble Sweep damage +25%.",
      effectTextZhHant: "荊棘橫掃傷害 +25%。",
    },
    { level: 3, angleDegAdd: 15, effectText: "Wider arc.", effectTextZhHant: "扇形角度更大。" },
    { level: 4, knockbackAdd: 2, effectText: "Knockback +2.", effectTextZhHant: "擊退 +2。" },
    {
      level: 5,
      baseDamageMult: 1.4,
      effectText: "Bramble Sweep damage +40%.",
      effectTextZhHant: "荊棘橫掃傷害 +40%。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: ["evo_root_network"],
  isUltimate: false,
};
