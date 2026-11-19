import type { HeartwoodEffect } from "./types";

/** `R-22.18` — thistledrift. */
export const thistledrift: HeartwoodEffect = {
  id: "thistledrift",
  classId: "archer",
  entries: [
    { stat: "moveSpeedPct", value: 0.2 },
    { stat: "dashRechargePct", value: 0.25 },
    { stat: "maxHealthPct", value: -0.15 },
  ],
  projectileCountAdd: 0,
  statusDurationMult: 1,
};
