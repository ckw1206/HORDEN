// `content/meta` module barrel (`10` §4.1). Re-exports and the unlock catalogue, by name.
import { unlock_aquafin } from "./unlocks/unlock-aquafin";
import { unlock_emberling } from "./unlocks/unlock-emberling";
import { unlock_thornback } from "./unlocks/unlock-thornback";
import type { UnlockDef } from "./types";

export type { UnlockDef, UnlockTrigger } from "./types";

/** `10` §3.1 R17 — every authored unlock (`R-15.7`). */
export const UNLOCK_DEFS: readonly UnlockDef[] = [
  unlock_emberling,
  unlock_aquafin,
  unlock_thornback,
];

/** The authored unlock files, paired with their records. */
export const UNLOCK_SOURCES: readonly { readonly file: string; readonly def: UnlockDef }[] =
  UNLOCK_DEFS.map((def) => ({
    file: `content/meta/unlocks/${def.id.replace(/_/g, "-")}.ts`,
    def,
  }));
