import { emberMote } from "@/content/abilities";
import type { ClassDef } from "./types";

/** The Mage (`R-20.1`, `R-20.2`); names and role line `04` §15.4. */
export const mage: ClassDef = {
  id: "mage",
  displayName: "Mage",
  nameZhHant: "法師",
  heroName: "Maren",
  heroNameZhHant: "瑪倫",
  roleLine: "Fragile, slow to cast, unmatched over an area.",
  roleLineZhHant: "脆弱、施法緩慢，範圍傷害無人能及。",
  healthMult: 0.8,
  moveSpeedMult: 1.0,
  critChanceMax: 0,
  attackRangeMax: 16,
  statModifiers: [
    { stat: "areaDamagePct", mode: "pct", value: 0.25 },
    { stat: "skillCooldownPct", mode: "pct", value: -0.1 },
    { stat: "basicAttackSpeedPct", mode: "pct", value: -0.3475 },
    { stat: "basicAttackDamagePct", mode: "pct", value: 0.1333 },
  ],
  basicAttackId: emberMote.id,
  dashStyle: "blink",
  weaponTypes: ["staff"],
  slots: ["weapon", "hat", "robe", "gloves", "earring", "necklace"],
  treeId: "mage_tree",
};
