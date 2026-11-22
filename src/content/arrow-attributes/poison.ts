/** `poison` — the Archer's poison arrow attribute (`R-21.14`, `R-21.15`). */

import type { ArrowAttributeDef } from "./types";

/** `R-21.17` — the factor on the poison attribute's Poison tick. */
export const ARROW_ATTRIBUTE_POISON_TICK_MULT = 2.0;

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
  statusDamageMult: ARROW_ATTRIBUTE_POISON_TICK_MULT,
};
