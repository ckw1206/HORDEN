/** `glass_jaw` — Glass Jaw (R-1.18, init brief §8.3 "Limited health"). */

import { GLASS_JAW_MAX_HEALTH_MULT } from "./constants";
import type { ChallengeModifierDef } from "./types";

export const glassJaw: ChallengeModifierDef = {
  id: "glass_jaw",
  displayName: "Glass Jaw",
  description: "Your max health is halved.",
  nameZhHant: "玻璃下巴",
  descriptionZhHant: "你的生命上限減半。",
  effects: { playerMaxHealthMult: GLASS_JAW_MAX_HEALTH_MULT },
};
