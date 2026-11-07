/** `mod_frenzied` (`06` §6.2): faster movement and a shorter attack interval. */

import type { EliteModifierId } from "@/content/keys";
import type { EliteModifierDef } from "./types";

export const modFrenzied: EliteModifierDef = {
  id: "mod_frenzied" as EliteModifierId,
  kind: "stat",
  params: { moveSpeedPct: 0.3, attackIntervalPct: -0.15 },
};
