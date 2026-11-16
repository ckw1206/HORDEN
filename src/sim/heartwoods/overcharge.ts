import type { HeartwoodEffect } from "./types";

/** `R-22.7` — overcharge. */
export const overcharge: HeartwoodEffect = {
  id: "overcharge",
  classId: "mage",
  entries: [
    { stat: "areaDamagePct", value: 0.3 },
    { stat: "skillCooldownPct", value: -0.15 },
  ],
  projectileCountAdd: 0,
  statusDurationMult: 1,
};
