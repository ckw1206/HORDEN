import { cleave } from "@/content/abilities";
import type { ClassDef } from "./types";

/** The Warrior (`R-20.1`, `R-20.2`); names and role line `04` §15.4. */
export const warrior: ClassDef = {
  id: "warrior",
  displayName: "Warrior",
  nameZhHant: "戰士",
  heroName: "Bram",
  heroNameZhHant: "布蘭",
  roleLine: "Toughest hide, heaviest blows, slowest stride.",
  roleLineZhHant: "最堅韌、出手最重、步伐最慢。",
  healthMult: 1.3,
  moveSpeedMult: 0.9,
  critChanceMax: 1.0,
  attackRangeMax: 14,
  statModifiers: [
    { stat: "damageReduction", mode: "flat", value: 0.12 },
    { stat: "dashRechargePct", mode: "pct", value: -0.2 },
    { stat: "areaDamagePct", mode: "pct", value: 0.1 },
    { stat: "skillCooldownPct", mode: "pct", value: 0.05 },
    { stat: "basicAttackSpeedPct", mode: "pct", value: 0.3 },
    { stat: "basicAttackDamagePct", mode: "pct", value: 0.3 },
  ],
  basicAttackId: cleave.id,
  dashStyle: "leap",
  weaponTypes: ["sword_shield", "greatsword"],
  slots: ["weapon", "hat", "top", "pants", "gloves", "earring", "necklace"],
  treeId: "warrior_tree",
};
