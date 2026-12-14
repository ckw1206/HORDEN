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
  description:
    "Needs Blaze Pillar Lv 5 and Flame Core. Turns Blaze Pillar into Inferno Maelstrom: a 5 m firestorm that follows you and burns every foe inside.",
  nameZhHant: "業火漩渦",
  descriptionZhHant:
    "需要烈焰火柱 Lv 5 與火焰核心。將烈焰火柱化為業火漩渦：半徑 5 公尺、跟著你移動的火焰風暴，燒傷範圍內所有敵人。",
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
  description:
    "Needs Tide Lance Lv 5 and Stone Skin. Turns Tide Lance into Deep Current: a 5 m undertow around you that slows every foe inside.",
  nameZhHant: "深流",
  descriptionZhHant:
    "需要潮汐之矛 Lv 5 與岩石之膚。將潮汐之矛化為深流：環繞你的 5 公尺暗流，使範圍內所有敵人減速。",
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
  description:
    "Needs Bramble Sweep Lv 5 and Broodroot. Turns Bramble Sweep into Root Network: poisonous roots that erupt under foes and linger for 3 s.",
  nameZhHant: "根脈網",
  descriptionZhHant:
    "需要荊棘橫掃 Lv 5 與巢根。將荊棘橫掃化為根脈網：在敵人腳下竄出並持續 3 秒的劇毒根鬚。",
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
  description:
    "Needs Umbral Darts Lv 5 and Keen Edge. Turns Umbral Darts into Umbral Tempest: homing darts that make every foe they hit Vulnerable.",
  nameZhHant: "暗影風暴",
  descriptionZhHant:
    "需要暗影飛鏢 Lv 5 與銳利之刃。將暗影飛鏢化為暗影風暴：使被擊中的敵人陷入易傷的追蹤飛鏢。",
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
