import { sunderingArc } from "@/content/abilities";
import { warrior } from "@/content/classes";
import { PLAYER_BASE_HEALTH } from "@/content/player";
import type { CharacterDef } from "./types";

/** `R-20.1`, `04` §15.1; identity tags `04` §10.4.1; unlock `R-15.7`. */
export const thornback: CharacterDef = {
  id: "thornback",
  modelId: "creature_thornback",
  classId: warrior.id,
  baseMaxHealth: PLAYER_BASE_HEALTH * warrior.healthMult,
  baseMoveSpeedMult: warrior.moveSpeedMult,
  statModifiers: warrior.statModifiers,
  startingAbilityId: warrior.basicAttackId,
  passiveTraitId: "root_attunement",
  ultimateId: sunderingArc.id,
  tags: ["summon", "area", "dot"],
  unlockRequirementId: "unlock_thornback",
};
