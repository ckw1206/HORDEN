/**
 * `inferno_maelstrom` — the evolution-exclusive output of
 * `evo_inferno_maelstrom` (`04` §9.5.1, `R-10.12`). It is **not** one of
 * §3.1's eight standard abilities nor one of §3.2's three ultimates: it exists
 * only as an evolution result, so its `isUltimate` is `false` and it carries no
 * `trigger: "manual"`. It is never offered as a `NewAbility`.
 *
 * Its level cap is `ABILITY_LEVEL_MAX_EVOLVED` (`R-10.12` step 3: `evolved =
 * true` unlocks the evolved cap), and its `evolutionIngredientOf` is empty — an
 * output is nobody's ingredient.
 *
 * Design note. `04` §9.5.1 authors a `baseDamagePerTick` field for this zone
 * output and flags that no `R-*` ID fixes it. The repository's `AbilityDef`
 * carries zone damage in `baseDamage`, the same field `stone_eruption`
 * uses, so the record uses it too and needs no type addition (`04` §9.5.1's
 * field is a rulebook gap it flags, not a shape this module invents).
 */

import type { AbilityDef } from "./types";
import { ABILITY_LEVEL_MAX_EVOLVED } from "./constants";

export const infernoMaelstrom: AbilityDef = {
  id: "inferno_maelstrom" as AbilityDef["id"],
  name: "Inferno Maelstrom",
  description: "A firestorm (5 m radius) follows you and burns every foe inside it.",
  nameZhHant: "業火漩渦",
  descriptionZhHant: "一團半徑 5 公尺的火焰風暴跟著你，燒傷範圍內的所有敵人。",
  iconId: "ico_inferno_maelstrom",
  element: "Fire",
  category: "aoe",
  synergyTags: ["element:fire", "area", "dot"],
  rarity: "Legendary",

  trigger: "interval",
  attackIntervalS: 1.1,
  castTimeS: 0,
  charges: 1,

  targetStrategy: "self_centered",
  targetFilter: "enemy",
  range: 5.0,
  requireLineOfSight: false,
  aimInherit: false,

  shape: "circle",
  radiusM: 5.0,
  angleDeg: 45,
  areaDurationS: 4.0,
  areaTickIntervalS: 0.5,

  deliveryKind: "aura",
  motion: "straight",
  homingTurnRateRadPerS: 0,
  ballistic: false,
  projectileSpeed: 0,
  lifetimeS: 0,

  baseDamage: 7,
  critEligible: true,
  critChanceBonus: 0,
  critMultOverride: null,
  damageScalingPerLevel: [1, 1, 1, 1, 1, 1],

  statusApplications: [{ kind: "Burn", chance: 1.0 }],
  multiHitTicks: 1,
  multiHitIntervalS: 0,
  piercing: 0,
  projectileCount: 1,
  spreadJitterDeg: 0,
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
      effectText: "Inferno Maelstrom damage +20%.",
      effectTextZhHant: "業火漩渦傷害 +20%。",
    },
    {
      level: 3,
      radiusAdd: 1.0,
      effectText: "Storm radius +1.0 m.",
      effectTextZhHant: "風暴半徑 +1.0 公尺。",
    },
    {
      level: 4,
      baseDamageMult: 1.2,
      effectText: "Inferno Maelstrom damage +20%.",
      effectTextZhHant: "業火漩渦傷害 +20%。",
    },
    {
      level: 5,
      baseDamageMult: 1.35,
      effectText: "Inferno Maelstrom damage +35%.",
      effectTextZhHant: "業火漩渦傷害 +35%。",
    },
    {
      level: 6,
      radiusAdd: 1.0,
      effectText: "Storm radius +1.0 m.",
      effectTextZhHant: "風暴半徑 +1.0 公尺。",
    },
  ],
  levelMax: ABILITY_LEVEL_MAX_EVOLVED,
  evolutionIngredientOf: [],
  isUltimate: false,
};
