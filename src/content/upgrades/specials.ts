/**
 * The **`Special`** evolution-carrier upgrade (`04` §9.5, `R-10.12`). It is the
 * offered card that resolves to `evo_inferno_maelstrom`; the `evolution` effect
 * names the recipe, and the recipe itself is data in `content/evolutions`
 * (`R-10.14`).
 */

import type { UpgradeDef } from "./types";

/** `up_evo_inferno_maelstrom` — the MVP evolution carrier (`04` §9.5). */
export const evoInfernoMaelstromUpgrade: UpgradeDef = {
  id: "up_evo_inferno_maelstrom" as UpgradeDef["id"],
  name: "Inferno Maelstrom",
  description: "Cinder Bolt becomes a raging storm.",
  nameZhHant: "業火漩渦",
  descriptionZhHant: "餘燼飛彈化為狂暴風暴。",
  iconId: "ico_inferno",
  category: "Special",
  rarity: "Legendary",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["element:fire", "area", "dot"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: true,
  effects: [{ kind: "evolution", evolutionId: "evo_inferno_maelstrom" }],
  fallback: false,
};

/** `up_evo_deep_current` — the `evo_deep_current` carrier (`04` §9.7). */
export const evoDeepCurrentUpgrade: UpgradeDef = {
  id: "up_evo_deep_current" as UpgradeDef["id"],
  name: "Deep Current",
  description: "Tide Lance becomes a circling undertow.",
  nameZhHant: "深流",
  descriptionZhHant: "潮汐長矛化為環繞的暗流。",
  iconId: "ico_deep_current",
  category: "Special",
  rarity: "Legendary",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["multiElement", "sustain", "area"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: true,
  effects: [{ kind: "evolution", evolutionId: "evo_deep_current" }],
  fallback: false,
};

/** `up_evo_root_network` — the `evo_root_network` carrier (`04` §9.7). */
export const evoRootNetworkUpgrade: UpgradeDef = {
  id: "up_evo_root_network" as UpgradeDef["id"],
  name: "Root Network",
  description: "Bramble Sweep takes root as a poisoned zone.",
  nameZhHant: "根脈網",
  descriptionZhHant: "荊棘橫掃扎根成一片劇毒區域。",
  iconId: "ico_root_network",
  category: "Special",
  rarity: "Legendary",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["area", "sustain", "dot"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: true,
  effects: [{ kind: "evolution", evolutionId: "evo_root_network" }],
  fallback: false,
};

/** `up_evo_umbral_tempest` — the `evo_umbral_tempest` carrier (`04` §9.7). */
export const evoUmbralTempestUpgrade: UpgradeDef = {
  id: "up_evo_umbral_tempest" as UpgradeDef["id"],
  name: "Umbral Tempest",
  description: "Umbral Darts become a seeking swarm.",
  nameZhHant: "暗影風暴",
  descriptionZhHant: "暗影飛鏢化為追蹤的鏢群。",
  iconId: "ico_umbral_tempest",
  category: "Special",
  rarity: "Legendary",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["multiElement", "crit"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: true,
  effects: [{ kind: "evolution", evolutionId: "evo_umbral_tempest" }],
  fallback: false,
};

/** Every `Special` upgrade, in declaration order. */
export const SPECIAL_UPGRADES: readonly UpgradeDef[] = [
  evoInfernoMaelstromUpgrade,
  evoDeepCurrentUpgrade,
  evoRootNetworkUpgrade,
  evoUmbralTempestUpgrade,
];
