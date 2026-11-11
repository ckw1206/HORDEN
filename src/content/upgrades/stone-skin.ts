/**
 * `stone_skin` — the sustain passive (`04` §7.6). One of the five MVP passives
 * (`R-10.15`). Flat damage reduction and health regen feed R-6.4 and R-7.2.
 */

import type { UpgradeDef } from "./types";

export const stoneSkin: UpgradeDef = {
  id: "stone_skin" as UpgradeDef["id"],
  name: "Stone Skin",
  description: "Harden your hide: take less damage and slowly recover.",
  nameZhHant: "岩石之膚",
  descriptionZhHant: "硬化你的皮膚：減少受到的傷害並緩慢恢復。",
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
