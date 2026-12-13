import { pyreCataclysm } from "@/content/abilities";
import { mage } from "@/content/classes";
import { PLAYER_BASE_HEALTH } from "@/content/player";
import type { CharacterDef } from "./types";

/** `R-20.1`, `04` §15.1; identity tags `04` §10.4.1; starter creature `R-15.7`. */
export const emberling: CharacterDef = {
  id: "emberling",
  modelId: "creature_emberling",
  classId: mage.id,
  baseMaxHealth: PLAYER_BASE_HEALTH * mage.healthMult,
  baseMoveSpeedMult: mage.moveSpeedMult,
  statModifiers: mage.statModifiers,
  startingAbilityId: mage.basicAttackId,
  passiveTraitId: "ember_attunement",
  ultimateId: pyreCataclysm.id,
  tags: ["element:fire", "dot", "area"],
  unlockRequirementId: "unlock_emberling",
};
