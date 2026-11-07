// `content/meta` module barrel (`10` §4.1). Re-exports and the two registries, by name.
import type { MetaUpgradeDef, UnlockDef } from "./types";

export type { MetaUpgradeDef, UnlockDef, UnlockTrigger } from "./types";

/** `10` §3.1 R16 — every authored permanent upgrade (`R-15.5`). Empty until the records land. */
export const META_UPGRADE_DEFS: readonly MetaUpgradeDef[] = [];

/** `10` §3.1 R17 — every authored unlock (`R-15.7`). Empty until the records land. */
export const UNLOCK_DEFS: readonly UnlockDef[] = [];
