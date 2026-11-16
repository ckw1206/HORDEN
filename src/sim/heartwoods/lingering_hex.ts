import type { HeartwoodEffect } from "./types";
import { HEARTWOOD_HEX_DURATION_MULT } from "./constants";

/** `R-22.7` — lingering_hex. */
export const lingeringHex: HeartwoodEffect = {
  id: "lingering_hex",
  classId: "mage",
  entries: [{ stat: "damagePct", value: -0.1 }],
  projectileCountAdd: 0,
  statusDurationMult: HEARTWOOD_HEX_DURATION_MULT,
};
