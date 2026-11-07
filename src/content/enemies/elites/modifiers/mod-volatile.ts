/** `mod_volatile` (`06` §6.2): on death the elite bursts in a Fire radius. */

import type { EliteModifierId } from "@/content/keys";
import type { EliteModifierDef } from "./types";

export const modVolatile: EliteModifierDef = {
  id: "mod_volatile" as EliteModifierId,
  kind: "onDeath",
  params: { radiusM: 3.5, damageFrac: 0.5, element: "Fire" },
};
