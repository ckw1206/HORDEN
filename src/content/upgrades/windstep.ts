/**
 * `windstep` — the Archer's evasion passive (`R-21.11`, `R-21.12`): `evadeChance` per level
 * into the evasion stage (`R-21.5`). Offered to the Archer only.
 */

import type { UpgradeDef } from "./types";

export const windstep: UpgradeDef = {
  id: "windstep" as UpgradeDef["id"],
  name: "Windstep",
  description: "You slip past more of the blows aimed at you.",
  nameZhHant: "踏風",
  descriptionZhHant: "你能閃過更多朝你而來的攻擊。",
  iconId: "ico_windstep",
  category: "Passive",
  rarity: "Common",
  maxLevel: 5,
  compatibleTags: ["any"],
  synergyTags: ["mobility"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "statModifier", stat: "evadeChance", mode: "flat", value: 0.03 }],
  classIds: ["archer"],
  fallback: false,
};
