/** `no_healing` — No Healing (R-1.18, init brief §8.3). */

import { NO_HEALING_MULT } from "./constants";
import type { ChallengeModifierDef } from "./types";

export const noHealing: ChallengeModifierDef = {
  id: "no_healing",
  displayName: "No Healing",
  description: "Nothing heals you. Not globes, not regen, not upgrades.",
  nameZhHant: "禁止治療",
  descriptionZhHant: "任何東西都無法治療你：治療球、回復與升級皆無效。",
  effects: { healingMult: NO_HEALING_MULT },
};
