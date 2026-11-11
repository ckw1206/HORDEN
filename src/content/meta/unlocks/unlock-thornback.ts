import type { UnlockDef } from "../types";

/** `R-15.7` — complete a Classic run once. */
export const unlock_thornback: UnlockDef = {
  id: "unlock_thornback",
  creatureId: "thornback",
  trigger: { kind: "stageCompletion", mode: "classic" },
  requirementText: "Complete a Classic run",
  requirementTextZhHant: "完成一次經典模式冒險",
};
