import { brambleSweep, verdantMaw } from "@/content/abilities";
import { PLAYER_BASE_HEALTH } from "@/content/player";
import { CREATURE_BASE_MOVE_SPEED_MULT } from "./constants";
import type { CharacterDef } from "./types";

/** `04` §3.1 #3 and §3.2; identity tags `04` §10.4.1; unlock `R-15.7`. */
export const thornback: CharacterDef = {
  id: "thornback",
  displayName: "Thornback",
  description: "A hardy bramble beast that sweeps its foes aside and summons a verdant maw.",
  nameZhHant: "棘背獸",
  descriptionZhHant: "強韌的荊棘野獸，把敵人掃到一旁，並召喚青翠巨口。",
  modelId: "creature_thornback",
  baseMaxHealth: PLAYER_BASE_HEALTH,
  baseMoveSpeedMult: CREATURE_BASE_MOVE_SPEED_MULT,
  statModifiers: [],
  startingAbilityId: brambleSweep.id,
  passiveTraitId: null,
  ultimateId: verdantMaw.id,
  tags: ["summon", "area", "dot"],
  unlockRequirementId: "unlock_thornback",
};
