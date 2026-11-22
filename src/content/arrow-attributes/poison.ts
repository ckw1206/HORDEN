/** `poison` — the Archer's poison arrow attribute (`R-21.14`, `R-21.15`). */

import type { ArrowAttributeDef } from "./types";

export const poisonArrow: ArrowAttributeDef = {
  id: "poison",
  name: "Blightfletch Arrow",
  description: "Your arrows drip venom and can poison their mark.",
  nameZhHant: "枯羽箭",
  descriptionZhHant: "箭矢滴著毒液，可使目標中毒。",
  iconId: "ico_venom_arrow",
  classId: "archer",
  synergyTags: ["element:earth", "dot"],
  statusApplications: [{ kind: "Poison", chance: 0.6 }],
  skillIntervalS: 1.5,
  bounceCount: 0,
};
