/**
 * `evo_deep_current` — the Water line-shot evolution path (`04` §9.7, §11B.5,
 * `R-10.12`): `tide_lance` at level 5 plus `stone_skin` evolves into the
 * `deep_current` aura. The line shot becomes a self-centred aura with a
 * guaranteed Slow, so delivery, targeting and status all change.
 */

import type { AbilityDefId } from "@/core/ids";
import type { EvolutionDef } from "./types";

export const evoDeepCurrent: EvolutionDef = {
  id: "evo_deep_current",
  name: "Deep Current",
  description: "Tide Lance sinks into a circling undertow.",
  nameZhHant: "深流",
  descriptionZhHant: "潮汐長矛沉入環繞的暗流。",
  iconId: "ico_deep_current",
  rarity: "Legendary",
  recipe: {
    outputAbilityDefId: "deep_current" as AbilityDefId,
    ingredients: [{ abilityDefId: "tide_lance" as AbilityDefId, minLevel: 5 }],
    requiredPassives: ["stone_skin"],
  },
  outputStartLevel: 1,
  overrides: {
    deliveryKind: "aura",
    shape: "circle",
    radiusM: 5.0,
    range: 5.0,
    areaDurationS: 4.0,
    areaTickIntervalS: 0.5,
    piercing: 0,
    statusApplications: [{ kind: "Slow", chance: 1.0, magnitudeOverride: 0.3 }],
    targetStrategy: "self_centered",
  },
  priority: 0,
  ingredientUpgradeIds: ["up_evo_deep_current"],
  compatibleTags: ["multiElement", "sustain"],
  changedDimensions: ["deliveryKind", "shape", "status", "area"],
  effectText:
    "Tide Lance becomes Deep Current: a circling undertow that slows everything near you.",
  effectTextZhHant: "潮汐長矛化為深流：環繞你的暗流使附近的一切減速。",
};
