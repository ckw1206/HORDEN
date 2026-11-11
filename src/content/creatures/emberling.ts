import { cinderBolt, pyreCataclysm } from "@/content/abilities";
import { PLAYER_BASE_HEALTH } from "@/content/player";
import { CREATURE_BASE_MOVE_SPEED_MULT } from "./constants";
import type { CharacterDef } from "./types";

/** `04` §3.1 #1 and §3.2; identity tags `04` §10.4.1; starter creature `R-15.7`. */
export const emberling: CharacterDef = {
  id: "emberling",
  displayName: "Emberling",
  description: "A small fire spirit that burns its foes with embers and a cataclysmic pyre.",
  nameZhHant: "焰靈",
  descriptionZhHant: "小型火靈，以餘燼與毀滅業火燒灼敵人。",
  modelId: "creature_emberling",
  baseMaxHealth: PLAYER_BASE_HEALTH,
  baseMoveSpeedMult: CREATURE_BASE_MOVE_SPEED_MULT,
  statModifiers: [],
  startingAbilityId: cinderBolt.id,
  passiveTraitId: null,
  ultimateId: pyreCataclysm.id,
  tags: ["element:fire", "dot", "area"],
  unlockRequirementId: "unlock_emberling",
};
