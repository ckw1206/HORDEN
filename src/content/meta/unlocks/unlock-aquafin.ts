import type { UnlockDef } from "../types";

/** `R-15.7` — defeat guardian_rootbeast once. */
export const unlock_aquafin: UnlockDef = {
  id: "unlock_aquafin",
  creatureId: "aquafin",
  trigger: { kind: "bossDefeat", bossId: "guardian_rootbeast" },
  requirementText: "Defeat the Rootbeast Guardian",
  requirementTextZhHant: "擊敗根獸守護者",
};
