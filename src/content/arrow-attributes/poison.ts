/** `poison` — the Archer's poison arrow attribute (`R-21.14`, `R-21.15`). */

import type { ArrowAttributeDef } from "./types";

/** `R-21.17` — the factor on the poison attribute's Poison tick. */
export const ARROW_ATTRIBUTE_POISON_TICK_MULT = 2.0;

export const poisonArrow: ArrowAttributeDef = {
  id: "poison",
  name: "Blightfletch Arrow",
  description: "Your arrows can poison the target (60%). Poison hits twice as hard.",
  nameZhHant: "枯羽箭",
  descriptionZhHant: "你的箭矢有 60% 機率使目標中毒，毒傷為一般的兩倍。",
  iconId: "ico_venom_arrow",
  classId: "archer",
  synergyTags: ["element:earth", "dot"],
  statusApplications: [{ kind: "Poison", chance: 0.6 }],
  skillIntervalS: 1.5,
  bounceCount: 0,
  statusDamageMult: ARROW_ATTRIBUTE_POISON_TICK_MULT,
};
