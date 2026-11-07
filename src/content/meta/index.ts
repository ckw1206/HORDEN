// `content/meta` module barrel (`10` §4.1). Re-exports and the two catalogues, by name.
import { agility } from "./upgrades/agility";
import { power } from "./upgrades/power";
import { precision } from "./upgrades/precision";
import { recovery } from "./upgrades/recovery";
import { vitality } from "./upgrades/vitality";
import { unlock_aquafin } from "./unlocks/unlock-aquafin";
import { unlock_emberling } from "./unlocks/unlock-emberling";
import { unlock_thornback } from "./unlocks/unlock-thornback";
import type { MetaUpgradeDef, UnlockDef } from "./types";

export type { MetaUpgradeDef, UnlockDef, UnlockTrigger } from "./types";
export { META_STAT_MULT_CAP, META_UPGRADE_LEVEL_MAX } from "./constants";

/** `10` §3.1 R16 — every authored permanent upgrade (`R-15.5`), in the order the hub lists them. */
export const META_UPGRADE_DEFS: readonly MetaUpgradeDef[] = [
  vitality,
  power,
  agility,
  precision,
  recovery,
];

/** `10` §3.1 R17 — every authored unlock (`R-15.7`). */
export const UNLOCK_DEFS: readonly UnlockDef[] = [
  unlock_emberling,
  unlock_aquafin,
  unlock_thornback,
];

/** The authored upgrade files, paired with their records, for load-time diagnostics. */
export const META_UPGRADE_SOURCES: readonly {
  readonly file: string;
  readonly def: MetaUpgradeDef;
}[] = META_UPGRADE_DEFS.map((def) => ({ file: `content/meta/upgrades/${def.id}.ts`, def }));

/** The authored unlock files, paired with their records. */
export const UNLOCK_SOURCES: readonly { readonly file: string; readonly def: UnlockDef }[] =
  UNLOCK_DEFS.map((def) => ({
    file: `content/meta/unlocks/${def.id.replace(/_/g, "-")}.ts`,
    def,
  }));
