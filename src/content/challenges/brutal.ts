/** `brutal` — Brutal (R-1.20): every hit on the player that has an attacker lands harder. */

import { BRUTAL_ENEMY_DAMAGE_MULT } from "./constants";
import type { ChallengeModifierDef } from "./types";

export const brutal: ChallengeModifierDef = {
  id: "brutal",
  displayName: "Brutal",
  description: "Enemies, bosses and their hazards hit you half again as hard.",
  nameZhHant: "殘暴",
  descriptionZhHant: "敵人、首領及其危險區域對你造成的傷害提高一半。",
  effects: { enemyDamageMult: BRUTAL_ENEMY_DAMAGE_MULT },
};
