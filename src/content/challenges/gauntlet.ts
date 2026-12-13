/** `gauntlet` — Gauntlet: Brutal and Swarm together (R-1.20). */

import {
  GAUNTLET_HARDENED_SEALS,
  GAUNTLET_REWARD_MULT,
  GAUNTLET_VICTORY_SIGILS,
} from "./constants";
import type { ChallengeDef } from "./types";

export const gauntlet: ChallengeDef = {
  id: "gauntlet",
  displayName: "Gauntlet",
  description:
    "Harder hits and faster spawns, both at once. Essence and gold pay ×2, and a Classic victory adds a Mending Sigil. A victory also pays a Hardened Seal.",
  nameZhHant: "試煉",
  descriptionZhHant:
    "更重的傷害與更快的敵人湧入，同時出現。精華與金幣 ×2，經典模式勝利額外獲得一枚修復印記。勝利另得一枚墨鐵印。",
  modifiers: ["brutal", "swarm"],
  rewardMult: GAUNTLET_REWARD_MULT,
  victorySigils: GAUNTLET_VICTORY_SIGILS,
  hardenedSeals: GAUNTLET_HARDENED_SEALS,
};
