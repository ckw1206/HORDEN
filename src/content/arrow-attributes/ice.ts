/** `ice` — the Archer's ice arrow attribute (`R-21.14`, `R-21.15`). */

import type { ArrowAttributeDef } from "./types";

export const iceArrow: ArrowAttributeDef = {
  id: "ice",
  name: "Rime Arrow",
  description: "Your arrows are frost-tipped and can freeze and slow their mark.",
  nameZhHant: "霜凝箭",
  descriptionZhHant: "箭矢帶著霜寒，可凍結並減速目標。",
  iconId: "ico_rime_arrow",
  classId: "archer",
  synergyTags: ["element:water"],
  statusApplications: [
    { kind: "Freeze", chance: 0.2 },
    { kind: "Slow", chance: 0.5 },
  ],
  skillIntervalS: 1.4,
  bounceCount: 0,
};
