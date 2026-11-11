import { bulwarkTide, tideLance } from "@/content/abilities";
import { PLAYER_BASE_HEALTH } from "@/content/player";
import { CREATURE_BASE_MOVE_SPEED_MULT } from "./constants";
import type { CharacterDef } from "./types";

/** `04` §3.1 #2 and §3.2; identity tags `04` §10.4.1; unlock `R-15.7`. */
export const aquafin: CharacterDef = {
  id: "aquafin",
  displayName: "Aquafin",
  description: "A swift water dweller that pierces with tide lances and shelters behind a tide.",
  nameZhHant: "潮鰭",
  descriptionZhHant: "敏捷的水生生物，以潮汐之矛刺穿敵人，並藏身於潮水之後。",
  modelId: "creature_aquafin",
  baseMaxHealth: PLAYER_BASE_HEALTH,
  baseMoveSpeedMult: CREATURE_BASE_MOVE_SPEED_MULT,
  statModifiers: [],
  startingAbilityId: tideLance.id,
  passiveTraitId: null,
  ultimateId: bulwarkTide.id,
  tags: ["multiElement", "sustain", "mobility"],
  unlockRequirementId: "unlock_aquafin",
};
