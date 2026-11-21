/**
 * The five MVP **Attribute** upgrades (`04` §7.6, `R-10.1`). One per base stat
 * — damage, max health, move speed, crit, ability damage — each capped at
 * `ATTRIBUTE_LEVEL_MAX` (`R-10.8`). Every record is pure data (`R-10.14`); the
 * sim's `UpgradeSystem` is the only code that reads them.
 */

import { ATTRIBUTE_LEVEL_MAX } from "./constants";
import type { UpgradeDef } from "./types";

/** `up_attr_damage` — `+6%` damage per level into the R-6.2 multiplicative pool. */
export const attrDamage: UpgradeDef = {
  id: "up_attr_damage" as UpgradeDef["id"],
  name: "Tempered Force",
  description: "+6% damage.",
  nameZhHant: "百鍊之力",
  descriptionZhHant: "傷害 +6%。",
  iconId: "ico_attr_damage",
  category: "Attribute",
  rarity: "Common",
  maxLevel: ATTRIBUTE_LEVEL_MAX,
  compatibleTags: ["any"],
  synergyTags: [],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "statModifier", stat: "damagePct", mode: "pct", value: 0.06 }],
  fallback: false,
};

/** `up_attr_max_health` — `+8%` max health per level. */
export const attrMaxHealth: UpgradeDef = {
  id: "up_attr_max_health" as UpgradeDef["id"],
  name: "Deep Reserves",
  description: "+8% max health.",
  nameZhHant: "深藏儲備",
  descriptionZhHant: "生命值上限 +8%。",
  iconId: "ico_attr_max_health",
  category: "Attribute",
  rarity: "Common",
  maxLevel: ATTRIBUTE_LEVEL_MAX,
  compatibleTags: ["any"],
  synergyTags: ["sustain"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "statModifier", stat: "maxHealthPct", mode: "pct", value: 0.08 }],
  fallback: false,
};

/** `up_attr_move_speed` — `+5%` move speed per level. */
export const attrMoveSpeed: UpgradeDef = {
  id: "up_attr_move_speed" as UpgradeDef["id"],
  name: "Light Step",
  description: "+5% move speed.",
  nameZhHant: "輕盈步伐",
  descriptionZhHant: "移動速度 +5%。",
  iconId: "ico_attr_move_speed",
  category: "Attribute",
  rarity: "Common",
  maxLevel: ATTRIBUTE_LEVEL_MAX,
  compatibleTags: ["any"],
  synergyTags: ["mobility"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "statModifier", stat: "moveSpeedPct", mode: "pct", value: 0.05 }],
  fallback: false,
};

/** `up_attr_crit` — `+3%` crit chance per level; not offered to the Mage (`R-20.12`, `R-21.12`). */
export const attrCrit: UpgradeDef = {
  id: "up_attr_crit" as UpgradeDef["id"],
  name: "Hunter's Eye",
  description: "+3% crit chance.",
  nameZhHant: "獵手之眼",
  descriptionZhHant: "爆擊率 +3%。",
  iconId: "ico_attr_crit",
  category: "Attribute",
  rarity: "Common",
  maxLevel: ATTRIBUTE_LEVEL_MAX,
  compatibleTags: ["any"],
  synergyTags: ["crit"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "statModifier", stat: "critChance", mode: "flat", value: 0.03 }],
  fallback: false,
  classIds: ["archer", "warrior"],
};

/** `up_passive_area` — `+6%` ability damage per level into the R-6.2 pool (`abilityPct`). */
export const attrArea: UpgradeDef = {
  id: "up_passive_area" as UpgradeDef["id"],
  name: "Focused Craft",
  description: "+6% ability damage.",
  nameZhHant: "精研匠藝",
  descriptionZhHant: "技能傷害 +6%。",
  iconId: "ico_attr_area",
  category: "Attribute",
  rarity: "Common",
  maxLevel: ATTRIBUTE_LEVEL_MAX,
  compatibleTags: ["any"],
  synergyTags: [],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "statModifier", stat: "abilityPct", mode: "pct", value: 0.06 }],
  fallback: false,
};

/** The five attribute upgrades, in declaration order. */
export const ATTRIBUTE_UPGRADES: readonly UpgradeDef[] = [
  attrDamage,
  attrMaxHealth,
  attrMoveSpeed,
  attrCrit,
  attrArea,
];
