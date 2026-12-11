/** `fire` — the Archer's fire arrow attribute (`R-21.14`, `R-21.15`). */

import type { ArrowAttributeDef } from "./types";

export const fireArrow: ArrowAttributeDef = {
  id: "fire",
  name: "Cinderfletch Arrow",
  description: "Your arrows can set the target alight (45% chance).",
  nameZhHant: "燼羽箭",
  descriptionZhHant: "你的箭矢有 45% 機率點燃目標。",
  iconId: "ico_ember_arrow",
  classId: "archer",
  synergyTags: ["element:fire", "dot"],
  statusApplications: [{ kind: "Burn", chance: 0.45 }],
  skillIntervalS: 1.4,
  bounceCount: 0,
};
