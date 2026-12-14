/**
 * `evo_inferno_maelstrom` — the MVP's single required evolution (`04` §9.5,
 * `R-10.12`). Ingredient `cinder_bolt` at level 5 plus the `flame_core` passive;
 * output `inferno_maelstrom`, authored as an evolution-exclusive `AbilityDef`
 * (`04` §9.5.1). This mirrors R-10.12's worked example
 * (`fireball + flame_core + fireball@5 → inferno_storm`, in the init brief's
 * placeholder names) in original IP.
 *
 * The `overrides` change delivery/targeting/area/status — a behaviour change,
 * not a damage tweak (`R-10.12`'s *"not simply damage"* rule), and
 * `changedDimensions` records that machine-checkably.
 */

import type { AbilityDefId } from "@/core/ids";
import type { EvolutionDef } from "./types";

export const evoInfernoMaelstrom: EvolutionDef = {
  id: "evo_inferno_maelstrom",
  name: "Inferno Maelstrom",
  description: "Blaze Pillar detonates into a whirling firestorm.",
  nameZhHant: "業火漩渦",
  descriptionZhHant: "烈焰火柱爆炸成一場旋轉的火暴。",
  iconId: "ico_inferno",
  rarity: "Legendary",
  recipe: {
    outputAbilityDefId: "inferno_maelstrom" as AbilityDefId,
    ingredients: [{ abilityDefId: "cinder_bolt" as AbilityDefId, minLevel: 5 }],
    requiredPassives: ["flame_core"],
  },
  outputStartLevel: 1,
  overrides: {
    deliveryKind: "aura",
    shape: "circle",
    radiusM: 5.0,
    areaDurationS: 4.0,
    areaTickIntervalS: 0.5,
    statusApplications: [{ kind: "Burn", chance: 1.0 }],
    targetStrategy: "self_centered",
  },
  priority: 0,
  ingredientUpgradeIds: ["up_evo_inferno_maelstrom"],
  compatibleTags: ["element:fire"],
  changedDimensions: ["deliveryKind", "shape", "status"],
  effectText:
    "Blaze Pillar becomes Inferno Maelstrom: an orbiting firestorm that burns everything it touches.",
  effectTextZhHant: "烈焰火柱化為業火漩渦：一團環繞旋轉的火暴，燒盡它所觸及的一切。",
};
