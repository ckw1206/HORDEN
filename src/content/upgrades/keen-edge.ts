/**
 * `keen_edge` — the crit passive (`04` §7.6). One of the five MVP passives
 * (`R-10.15`). It adds crit chance and crit multiplier through the R-6.3 path. It is not
 * offered to a class whose `critChanceMax` is 0 (`R-20.12`, `R-21.12`).
 */

import type { UpgradeDef } from "./types";

export const keenEdge: UpgradeDef = {
  id: "keen_edge" as UpgradeDef["id"],
  name: "Keen Edge",
  description: "Per level: +5% crit chance and +10% crit damage.",
  nameZhHant: "銳利之刃",
  descriptionZhHant: "每級：爆擊率 +5%，爆擊傷害 +10%。",
  iconId: "ico_keen_edge",
  category: "Passive",
  rarity: "Rare",
  maxLevel: 8,
  compatibleTags: ["any"],
  synergyTags: ["crit"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [
    { kind: "statModifier", stat: "critChance", mode: "flat", value: 0.05 },
    { kind: "statModifier", stat: "critMultiplier", mode: "flat", value: 0.1 },
  ],
  fallback: false,
  classIds: ["archer", "warrior"],
};
