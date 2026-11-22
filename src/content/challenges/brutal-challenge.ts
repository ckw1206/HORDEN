/** `brutal` — Brutal: harder enemy hits (R-1.20). */

import { BRUTAL_REWARD_MULT } from "./constants";
import type { ChallengeDef } from "./types";

export const brutalChallenge: ChallengeDef = {
  id: "brutal",
  displayName: "Brutal",
  description: "Every enemy hit on you lands half again as hard. Essence and gold pay ×1.5.",
  nameZhHant: "殘暴",
  descriptionZhHant: "每次敵人命中你的傷害都提高一半。精華與金幣 ×1.5。",
  modifiers: ["brutal"],
  rewardMult: BRUTAL_REWARD_MULT,
};
