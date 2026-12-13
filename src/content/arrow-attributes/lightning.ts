/** `lightning` — the Archer's lightning arrow attribute (`R-21.14`, `R-21.15`). */

import type { ArrowAttributeDef } from "./types";

/** `R-21.16` — the damage factor on a lightning attribute bounce hop. */
export const ARROW_ATTRIBUTE_BOUNCE_DAMAGE_MULT = 0.5;

export const lightningArrow: ArrowAttributeDef = {
  id: "lightning",
  name: "Stormfletch Arrow",
  description:
    "Your arrows can shock the target (35%) and arc to up to 3 more foes for 50% damage each.",
  nameZhHant: "雷羽箭",
  descriptionZhHant: "你的箭矢有 35% 機率電擊目標，並彈向最多 3 名其他敵人（各造成 50% 傷害）。",
  iconId: "ico_storm_arrow",
  classId: "archer",
  synergyTags: ["element:lightning"],
  statusApplications: [{ kind: "Shock", chance: 0.35 }],
  skillIntervalS: 1.6,
  bounceCount: 3,
  bounceDamageMult: ARROW_ATTRIBUTE_BOUNCE_DAMAGE_MULT,
};
