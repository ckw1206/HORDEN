import { META_UPGRADE_LEVEL_MAX } from "../constants";
import type { MetaUpgradeDef } from "../types";

/** `R-15.5` (price and effect per level), `R-15.13` (the stat it feeds). */
export const vitality: MetaUpgradeDef = {
  id: "vitality",
  displayName: "Hardened Vessel",
  description: "More maximum health.",
  nameZhHant: "金剛之軀",
  descriptionZhHant: "提高生命值上限。",
  stat: "maxHealthPct",
  effectPerLevel: 0.04,
  costBase: 50,
  levelMax: META_UPGRADE_LEVEL_MAX,
  iconId: "ico_meta_vitality",
};
