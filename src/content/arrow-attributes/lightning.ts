/** `lightning` — the Archer's lightning arrow attribute (`R-21.14`, `R-21.15`). */

import type { ArrowAttributeDef } from "./types";

/** `R-21.16` — the damage factor on a lightning attribute bounce hop. */
export const ARROW_ATTRIBUTE_BOUNCE_DAMAGE_MULT = 0.05;

export const lightningArrow: ArrowAttributeDef = {
  id: "lightning",
  name: "Stormfletch Arrow",
  description: "Your arrows crackle, shock their mark and leap to the nearest unhit foe.",
  nameZhHant: "雷羽箭",
  descriptionZhHant: "箭矢帶電，電擊目標並彈向最近的未命中敵人。",
  iconId: "ico_storm_arrow",
  classId: "archer",
  synergyTags: ["element:lightning"],
  statusApplications: [{ kind: "Shock", chance: 0.35 }],
  skillIntervalS: 1.6,
  bounceCount: 3,
  bounceDamageMult: ARROW_ATTRIBUTE_BOUNCE_DAMAGE_MULT,
};
