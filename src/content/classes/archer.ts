import { swiftshot } from "@/content/abilities";
import type { ClassDef } from "./types";

/** The Archer (`R-20.1`, `R-20.2`); names and role line `04` §15.4. */
export const archer: ClassDef = {
  id: "archer",
  displayName: "Archer",
  nameZhHant: "弓箭手",
  heroName: "Wren",
  heroNameZhHant: "芮恩",
  roleLine: "Swift and precise: fastest feet, fastest shots.",
  roleLineZhHant: "迅捷精準：腳步最快，出手最快。",
  healthMult: 1.0,
  moveSpeedMult: 1.15,
  critChanceMax: 1.0,
  attackRangeMax: 18,
  statModifiers: [
    { stat: "damageReduction", mode: "flat", value: 0.05 },
    { stat: "dashRechargePct", mode: "pct", value: 0.22 },
    { stat: "areaDamagePct", mode: "pct", value: -0.1 },
    { stat: "skillCooldownPct", mode: "pct", value: 0.15 },
    { stat: "basicAttackSpeedPct", mode: "pct", value: 0.28 },
    { stat: "evadeChance", mode: "flat", value: 0.08 },
  ],
  basicAttackId: swiftshot.id,
  dashStyle: "dash",
  weaponTypes: ["bow"],
  slots: ["weapon", "hat", "top", "pants", "gloves", "earring", "necklace"],
  treeId: "archer_tree",
};
