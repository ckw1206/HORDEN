import type { HeartwoodEffect } from "./types";

/** `R-22.7` — splinterfletch. */
export const splinterfletch: HeartwoodEffect = {
  id: "splinterfletch",
  classId: "archer",
  entries: [
    { stat: "basicAttackDamagePct", value: -0.3 },
    { stat: "areaDamagePct", value: 0.25 },
  ],
  projectileCountAdd: 2,
  statusDurationMult: 1,
};
