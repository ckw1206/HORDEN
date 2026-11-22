/** `swarm` — Swarm: faster spawns (R-1.20). */

import { SWARM_REWARD_MULT } from "./constants";
import type { ChallengeDef } from "./types";

export const swarmChallenge: ChallengeDef = {
  id: "swarm",
  displayName: "Swarm",
  description: "Enemies pour in half again as fast. Essence and gold pay ×1.5.",
  nameZhHant: "蜂擁",
  descriptionZhHant: "敵人湧入的速度提高一半。精華與金幣 ×1.5。",
  modifiers: ["swarm"],
  rewardMult: SWARM_REWARD_MULT,
};
