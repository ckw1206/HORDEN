/**
 * `evo_root_network` — the Earth melee evolution path (`04` §9.7, §11B.5,
 * `R-10.12`): `bramble_sweep` at level 5 plus `broodroot` evolves into the
 * `root_network` ground zone. The melee arc becomes a lingering Earth zone that
 * poisons, so delivery, targeting, area, status and element all change.
 */

import type { AbilityDefId } from "@/core/ids";
import type { EvolutionDef } from "./types";

export const evoRootNetwork: EvolutionDef = {
  id: "evo_root_network",
  name: "Root Network",
  description: "Bramble Sweep takes root beneath the horde.",
  nameZhHant: "根脈網",
  descriptionZhHant: "荊棘橫掃在敵群腳下扎根。",
  iconId: "ico_root_network",
  rarity: "Legendary",
  recipe: {
    outputAbilityDefId: "root_network" as AbilityDefId,
    ingredients: [{ abilityDefId: "bramble_sweep" as AbilityDefId, minLevel: 5 }],
    requiredPassives: ["broodroot"],
  },
  outputStartLevel: 1,
  overrides: {
    deliveryKind: "ground_zone",
    element: "Earth",
    shape: "circle",
    radiusM: 3.5,
    range: 14,
    areaDurationS: 3.0,
    areaTickIntervalS: 0.5,
    knockback: 0,
    stunChance: 0,
    statusApplications: [{ kind: "Poison", chance: 1.0 }],
    targetStrategy: "ground_targeted",
  },
  priority: 0,
  ingredientUpgradeIds: ["up_evo_root_network"],
  compatibleTags: ["area", "sustain"],
  changedDimensions: ["deliveryKind", "shape", "status", "area", "element"],
  effectText:
    "Bramble Sweep becomes Root Network: poisoned roots erupt under the nearest pack and linger.",
  effectTextZhHant: "荊棘橫掃化為根脈網：帶毒的根鬚在最近的敵群腳下竄出並持續存在。",
};
