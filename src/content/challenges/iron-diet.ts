/** `iron_diet` — Iron Diet: the init brief §8.3 hardship set (R-1.17). */

import type { ChallengeDef } from "./types";

export const ironDiet: ChallengeDef = {
  id: "iron_diet",
  displayName: "Iron Diet",
  description: "Half the health, none of the healing.",
  nameZhHant: "鐵血節食",
  descriptionZhHant: "生命減半，且無法治療。",
  modifiers: ["glass_jaw", "no_healing"],
};
