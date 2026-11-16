import type { HeartwoodEffect } from "./types";

/** `R-22.7` — hair_trigger. */
export const hairTrigger: HeartwoodEffect = {
  id: "hair_trigger",
  classId: "archer",
  entries: [
    { stat: "basicAttackSpeedPct", value: 0.4 },
    { stat: "basicAttackDamagePct", value: -0.2 },
  ],
  projectileCountAdd: 0,
  statusDurationMult: 1,
};
