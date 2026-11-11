import type { UnlockDef } from "../types";

/** `R-15.7` — the starter creature. */
export const unlock_emberling: UnlockDef = {
  id: "unlock_emberling",
  creatureId: "emberling",
  trigger: { kind: "starter" },
  requirementText: "Available from the start",
  requirementTextZhHant: "一開始即可使用",
};
