/** `proving_grounds` — Proving Grounds: Brutal and Shy Gems, always on Hard (R-23.38). */

import { PROVING_GROUNDS_HARDENED_SEALS, PROVING_GROUNDS_REWARD_MULT } from "./constants";
import type { ChallengeDef } from "./types";

export const provingGrounds: ChallengeDef = {
  id: "proving_grounds",
  displayName: "Proving Grounds",
  description:
    "Always played on Hard. Enemy hits land half again as hard and XP gems run from you. Essence and gold pay ×1.5, and a victory pays three extra Hardened Seals.",
  nameZhHant: "試煉場",
  descriptionZhHant:
    "固定為困難難度。敵人命中的傷害提高一半，經驗寶石會逃跑。精華與金幣 ×1.5，勝利額外獲得三枚墨鐵印。",
  modifiers: ["brutal", "shy_gems"],
  rewardMult: PROVING_GROUNDS_REWARD_MULT,
  hardenedSeals: PROVING_GROUNDS_HARDENED_SEALS,
  forcedDifficulty: "Hard",
};
