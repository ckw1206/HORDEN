import type { HeartwoodEffect } from "./types";

/** `R-22.18` — aegis mind. */
export const aegisMind: HeartwoodEffect = {
  id: "aegis_mind",
  classId: "mage",
  entries: [
    { stat: "damageReduction", value: 0.12 },
    { stat: "maxHealthPct", value: 0.15 },
    { stat: "damagePct", value: -0.12 },
  ],
  projectileCountAdd: 0,
  statusDurationMult: 1,
};
