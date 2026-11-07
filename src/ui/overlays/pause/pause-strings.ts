/**
 * `ui/overlays/pause/pause-strings` — the pause menu's copy. The confirm line is the exact
 * string `08` §8.1 fixes; the two disabled-panel labels are the exact strings of `08` §2.4.
 */

import { NOT_IN_PHASE } from "../../settings";

export const PAUSE_STRINGS = {
  heading: "Paused",
  resume: "Resume",
  settings: "Settings",
  exitRun: "Exit run",
  confirm: "Abandon this run? Essence earned is kept.",
  confirmYes: "Abandon run",
  confirmNo: "Keep playing",
  region: "Region",
  time: "Time",
  buildInspector: `Current build — ${NOT_IN_PHASE}`,
  runStatistics: `Run statistics — ${NOT_IN_PHASE}`,
} as const;
