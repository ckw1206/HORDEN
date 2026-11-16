import type { HeartwoodEffect } from "./types";

/** `R-22.7` — bulwark_stance. */
export const bulwarkStance: HeartwoodEffect = {
  id: "bulwark_stance",
  classId: "warrior",
  entries: [
    { stat: "damageReduction", value: 0.1 },
    { stat: "maxHealthPct", value: 0.2 },
    { stat: "moveSpeedPct", value: -0.1 },
  ],
  projectileCountAdd: 0,
  statusDurationMult: 1,
};
