import type { HeartwoodEffect } from "./types";

/** `R-22.7` — sapfury. */
export const sapfury: HeartwoodEffect = {
  id: "sapfury",
  classId: "warrior",
  entries: [
    { stat: "basicAttackSpeedPct", value: 0.25 },
    { stat: "damageReduction", value: -0.1 },
  ],
  projectileCountAdd: 0,
  statusDurationMult: 1,
};
