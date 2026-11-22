/** `lightning` — the Archer's lightning arrow attribute (`R-21.14`, `R-21.15`). */

import type { ArrowAttributeDef } from "./types";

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
};
