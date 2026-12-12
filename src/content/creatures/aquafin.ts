import { quickeningGale } from "@/content/abilities";
import { archer } from "@/content/classes";
import { PLAYER_BASE_HEALTH } from "@/content/player";
import type { CharacterDef } from "./types";

/** `R-20.1`, `04` §15.1; identity tags `04` §10.4.1; unlock `R-15.7`. */
export const aquafin: CharacterDef = {
  id: "aquafin",
  displayName: "Aquafin",
  description: "A swift water dweller that looses quick arrows and rides a quickening gale.",
  nameZhHant: "潮鰭",
  descriptionZhHant: "敏捷的水生生物，射出迅捷箭矢，並乘著疾風而行。",
  modelId: "creature_aquafin",
  classId: archer.id,
  baseMaxHealth: PLAYER_BASE_HEALTH * archer.healthMult,
  baseMoveSpeedMult: archer.moveSpeedMult,
  statModifiers: archer.statModifiers,
  startingAbilityId: archer.basicAttackId,
  passiveTraitId: "tide_attunement",
  ultimateId: quickeningGale.id,
  tags: ["multiElement", "sustain", "mobility"],
  unlockRequirementId: "unlock_aquafin",
};
