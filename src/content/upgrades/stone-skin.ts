/**
 * `stone_skin` — the sustain passive (`04` §7.6). One of the five MVP passives
 * (`R-10.15`). Flat damage reduction and health regen feed R-6.4 and R-7.2.
 */

import type { UpgradeDef } from "./types";

export const stoneSkin: UpgradeDef = {
  id: "stone_skin" as UpgradeDef["id"],
  name: "Stone Skin",
  description: "Per level: take 4% less damage and regain 0.5 health per second.",
  nameZhHant: "岩石之膚",
  descriptionZhHant: "每級：受到的傷害 -4%，每秒恢復 0.5 點生命。",
  iconId: "ico_stone_skin",
  category: "Passive",
  rarity: "Rare",
  maxLevel: 8,
  compatibleTags: ["any"],
  synergyTags: ["sustain"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [
    { kind: "statModifier", stat: "damageReduction", mode: "flat", value: 0.04 },
    { kind: "statModifier", stat: "healthRegenPerSecond", mode: "flat", value: 0.5 },
  ],
  fallback: false,
};
