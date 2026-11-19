import type { HeartwoodEffect } from "./types";

/** `R-22.18` — windwalker. */
export const windwalker: HeartwoodEffect = {
  id: "windwalker",
  classId: "archer",
  entries: [
    { stat: "moveSpeedPct", value: 0.2 },
    { stat: "dashRechargePct", value: 0.25 },
    { stat: "maxHealthPct", value: -0.15 },
  ],
  projectileCountAdd: 0,
  statusDurationMult: 1,
};
