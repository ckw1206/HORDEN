/** `content/gear/materials` — the two upgrade materials (`20-equipment.md` §2, `R-23.6`). */

import type { MaterialDef, MaterialId } from "./types";

export const MATERIALS: readonly MaterialDef[] = [
  { id: "ember_shard", displayName: "Ember Shard", nameZhHant: "燼晶碎片" },
  { id: "aether_core", displayName: "Aether Core", nameZhHant: "以太核心" },
];

/** The material ids in `20` §2's order. */
export const MATERIAL_IDS: readonly MaterialId[] = ["ember_shard", "aether_core"];
