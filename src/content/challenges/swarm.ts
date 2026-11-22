/** `swarm` — Swarm (R-1.20): enemies arrive faster; the caps are unchanged. */

import { SWARM_SPAWN_MULT } from "./constants";
import type { ChallengeModifierDef } from "./types";

export const swarm: ChallengeModifierDef = {
  id: "swarm",
  displayName: "Swarm",
  description: "Enemies pour in half again as fast. The arena holds no more of them at once.",
  nameZhHant: "蜂擁",
  descriptionZhHant: "敵人湧入的速度提高一半。場上同時存在的敵人上限不變。",
  effects: { spawnRateMult: SWARM_SPAWN_MULT },
};
