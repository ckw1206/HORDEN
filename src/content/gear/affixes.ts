/**
 * `content/gear/affixes` — the affix list (`20-equipment.md` §4), the implicit stat by
 * slot (§3) and the per-base implicit overrides (§3). Ascending affix id is the draw order of
 * `R-23.5`.
 */

import type { GearSlot } from "@/content/keys";
import type { AffixDef, GearStat } from "./types";

/** `20` §3 — the implicit stat fixed by each slot. */
export const IMPLICIT_STAT: Readonly<Record<GearSlot, GearStat>> = {
  weapon: { stat: "basicAttackDamagePct" },
  hat: { stat: "critChance" },
  top: { stat: "maxHealthFlat" },
  pants: { stat: "moveSpeedPct" },
  robe: { stat: "maxHealthFlat" },
  gloves: { stat: "basicAttackSpeedPct" },
  earring: { stat: "skillCooldownPct" },
  necklace: { stat: "damagePct" },
};

/**
 * `20` §3 — bases whose implicit line differs from their slot's. The `R-23.5` affix draw
 * still excludes the slot's implicit stat, so an override names a stat no affix of its slot
 * carries: a stored item's affixes are what the draw gives either way, and no affix repeats
 * the implicit's stat.
 */
export const IMPLICIT_OVERRIDES: readonly {
  readonly baseId: string;
  readonly implicit: GearStat;
}[] = [{ baseId: "starlit_circlet", implicit: { stat: "areaDamagePct" } }];

/** `20` §4, in ascending id (`R-23.5`, `R-16.4`). */
export const AFFIXES: readonly AffixDef[] = [
  {
    id: "cruel",
    displayName: "Cruel",
    nameZhHant: "殘酷",
    stat: "critMultiplier",
    slots: ["weapon", "hat", "necklace"],
  },
  {
    id: "elusive",
    displayName: "Elusive",
    nameZhHant: "飄忽",
    stat: "evadeChance",
    slots: ["top", "robe", "pants", "earring"],
  },
  {
    id: "fierce",
    displayName: "Fierce",
    nameZhHant: "兇猛",
    stat: "damagePct",
    slots: ["weapon", "gloves"],
  },
  {
    id: "focused",
    displayName: "Focused",
    nameZhHant: "專注",
    stat: "skillCooldownPct",
    slots: ["hat"],
  },
  {
    id: "gleaning",
    displayName: "Gleaning",
    nameZhHant: "拾穗",
    stat: "pickupRadiusPct",
    slots: ["pants", "earring"],
  },
  {
    id: "gusting",
    displayName: "Gusting",
    nameZhHant: "疾風",
    stat: "dashRechargePct",
    slots: ["pants"],
  },
  {
    id: "hasty",
    displayName: "Hasty",
    nameZhHant: "急速",
    stat: "basicAttackSpeedPct",
    slots: ["weapon"],
  },
  {
    id: "heavy",
    displayName: "Heavy",
    nameZhHant: "沉重",
    stat: "basicAttackDamagePct",
    slots: ["gloves"],
  },
  {
    id: "honed",
    displayName: "Honed",
    nameZhHant: "精磨",
    stat: "critChance",
    slots: ["weapon", "gloves", "earring"],
  },
  {
    id: "of_cinders",
    displayName: "of Cinders",
    nameZhHant: "餘燼之",
    stat: "elementPct",
    element: "Fire",
    slots: ["weapon", "earring", "necklace"],
  },
  {
    id: "of_roots",
    displayName: "of Roots",
    nameZhHant: "根脈之",
    stat: "elementPct",
    element: "Earth",
    slots: ["weapon", "earring", "necklace"],
  },
  {
    id: "of_storms",
    displayName: "of Storms",
    nameZhHant: "風暴之",
    stat: "elementPct",
    element: "Lightning",
    slots: ["weapon", "earring", "necklace"],
  },
  {
    id: "of_tides",
    displayName: "of Tides",
    nameZhHant: "潮汐之",
    stat: "elementPct",
    element: "Water",
    slots: ["weapon", "earring", "necklace"],
  },
  {
    id: "stout",
    displayName: "Stout",
    nameZhHant: "健壯",
    stat: "maxHealthPct",
    slots: ["hat", "top", "robe", "necklace"],
  },
  {
    id: "sturdy",
    displayName: "Sturdy",
    nameZhHant: "堅實",
    stat: "maxHealthFlat",
    slots: ["pants"],
  },
  {
    id: "sweeping",
    displayName: "Sweeping",
    nameZhHant: "橫掃",
    stat: "areaDamagePct",
    slots: ["weapon", "gloves", "necklace"],
  },
  {
    id: "verdant",
    displayName: "Verdant",
    nameZhHant: "回春",
    stat: "healthRegenPerSecond",
    slots: ["hat", "top", "robe", "necklace"],
  },
  {
    id: "warded",
    displayName: "Warded",
    nameZhHant: "守護",
    stat: "damageReduction",
    slots: ["hat", "top", "robe", "pants"],
  },
];
