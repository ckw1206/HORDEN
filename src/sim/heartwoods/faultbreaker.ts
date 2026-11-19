import type { HeartwoodEffect } from "./types";

/** `R-22.18` — faultbreaker. */
export const faultbreaker: HeartwoodEffect = {
  id: "faultbreaker",
  classId: "warrior",
  entries: [
    { stat: "areaDamagePct", value: 0.3 },
    { stat: "elementPct", element: "Earth", value: 0.2 },
    { stat: "basicAttackDamagePct", value: -0.2 },
  ],
  projectileCountAdd: 0,
  statusDurationMult: 1,
};
