/** `gauntlet` — Gauntlet: Brutal and Swarm together (R-1.20). */

import type { ChallengeDef } from "./types";

export const gauntlet: ChallengeDef = {
  id: "gauntlet",
  displayName: "Gauntlet",
  description: "Harder hits and faster spawns, both at once.",
  nameZhHant: "試煉",
  descriptionZhHant: "更重的傷害與更快的敵人湧入，同時出現。",
  modifiers: ["brutal", "swarm"],
};
