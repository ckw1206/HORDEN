/** `shy_gems` — Shy Gems (R-1.19). */

import { SHY_GEMS_FLEE_RADIUS_MULT, SHY_GEMS_FLEE_SPEED_MPS } from "./constants";
import type { ChallengeModifierDef } from "./types";

export const shyGems: ChallengeModifierDef = {
  id: "shy_gems",
  displayName: "Shy Gems",
  description:
    "XP gems and heal globes are shy. They scurry away when you come close, so run them down.",
  nameZhHant: "害羞寶石",
  descriptionZhHant: "經驗寶石與治療球很害羞，你一靠近就會逃跑。追上它們吧。",
  effects: {
    orbFleeSpeedMps: SHY_GEMS_FLEE_SPEED_MPS,
    orbFleeRadiusMult: SHY_GEMS_FLEE_RADIUS_MULT,
  },
};
