/** `mod_warded` (`06` §6.2): flat damage reduction added to the elite's `R-6.4` DR. */

import type { EliteModifierId } from "@/content/keys";
import type { EliteModifierDef } from "./types";

export const modWarded: EliteModifierDef = {
  id: "mod_warded" as EliteModifierId,
  kind: "stat",
  params: { armorDRAdd: 0.25 },
};
