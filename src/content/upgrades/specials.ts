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

/** Every `Special` upgrade, in declaration order. */
export const SPECIAL_UPGRADES: readonly UpgradeDef[] = [evoInfernoMaelstromUpgrade];
