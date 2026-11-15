/**
 * `evo_umbral_tempest` — the critical-damage evolution path (`04` §9.7,
 * `R-10.12`, init brief §5.5 "Critical damage"): `umbral_darts` at level 5 plus
 * `keen_edge` evolves into `umbral_tempest`. The straight fan becomes homing
 * (at the `R-5.8` turn rate) and every hit applies Vulnerability, so motion and
 * status change.
 */

import type { AbilityDefId } from "@/core/ids";
import type { EvolutionDef } from "./types";

export const evoUmbralTempest: EvolutionDef = {
  id: "evo_umbral_tempest",
  name: "Umbral Tempest",
  description: "Umbral Darts learn to hunt.",
  nameZhHant: "暗影風暴",
  descriptionZhHant: "暗影飛鏢學會了獵殺。",
  iconId: "ico_umbral_tempest",
  rarity: "Legendary",
  recipe: {
    outputAbilityDefId: "umbral_tempest" as AbilityDefId,
    ingredients: [{ abilityDefId: "umbral_darts" as AbilityDefId, minLevel: 5 }],
    requiredPassives: ["keen_edge"],
  },
  outputStartLevel: 1,
  overrides: {
    motion: "homing",
    homingTurnRateRadPerS: 3.0,
    statusApplications: [{ kind: "Vulnerability", chance: 1.0 }],
  },
  priority: 0,
  ingredientUpgradeIds: ["up_evo_umbral_tempest"],
  compatibleTags: ["multiElement", "crit"],
  changedDimensions: ["motion", "status"],
  effectText:
    "Umbral Darts become Umbral Tempest: seeking darts that leave every foe they strike Vulnerable.",
  effectTextZhHant: "暗影飛鏢化為暗影風暴：追蹤飛鏢使每個被擊中的敵人陷入易傷。",
};
