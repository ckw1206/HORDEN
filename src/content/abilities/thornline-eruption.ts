/**
 * `thornline_eruption` — class-pool ability of the Warrior (`R-21.1`, `R-21.11`).
 * Earth · ground_line · cooldown.
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX } from "./constants";

export const thornlineEruption: AbilityDef = {
  id: "thornline_eruption" as AbilityDef["id"],
  name: "Thornline Eruption",
  description:
    "Every 6 s, 6 thorn bursts erupt in a line along your aim. Foes hit are slowed (30%).",
  nameZhHant: "荊線地刺",
  descriptionZhHant: "每 6 秒沿瞄準方向連續竄出 6 次地刺，被擊中的敵人有 30% 機率減速。",
  iconId: "ico_thornline_eruption",
  element: "Earth",
  category: "aoe",
  synergyTags: ["area", "element:earth"],
  rarity: "Rare",

  trigger: "cooldown",
  cooldownS: 6.0,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "directional",
  targetFilter: "enemy",
  range: 12,
  requireLineOfSight: false,
  aimInherit: true,

  shape: "circle",
  radiusM: 1.6,
  angleDeg: 45,
  areaDurationS: 0,
  areaTickIntervalS: 0.5,

  deliveryKind: "ground_line",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 0,
  lifetimeS: 3.0,

  baseDamage: 20,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],

  statusApplications: [{ kind: "Slow", chance: 0.3 }],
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

  lineCount: 6,
  lineSpacingM: 2.0,
  lineStepS: 0.08,

  summon: null,

  levelDescriptions: [],
  upgradeTrack: [
    {
      level: 2,
      baseDamageMult: 1.2,
      effectText: "Thornline Eruption damage +20%.",
      effectTextZhHant: "荊線地刺傷害 +20%。",
    },
    {
      level: 3,
      lineCountAdd: 2,
      effectText: "Two more eruptions.",
      effectTextZhHant: "多兩次地刺。",
    },
    {
      level: 4,
      radiusAdd: 0.4,
      effectText: "Radius +0.4 m.",
      effectTextZhHant: "半徑 +0.4 公尺。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      radiusAdd: 1.0,
      cooldownMult: 0.8,
      effectText:
        "Thornfield: damage +35%, each eruption 1 m wider and the cooldown 20% shorter. Golden thorns burst from the cracked ground.",
      effectTextZhHant:
        "荊棘原野：傷害 +35%，每次地刺半徑 +1 公尺，冷卻縮短 20%；金色荊棘從裂開的地面湧出。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX,
  evolutionIngredientOf: [],
  isUltimate: false,
};
