import { META_UPGRADE_LEVEL_MAX } from "../constants";
import type { MetaUpgradeDef } from "../types";

/** `R-15.5` (price and effect per level), `R-15.13` (the stat it feeds). */
export const agility: MetaUpgradeDef = {
  id: "agility",
  displayName: "Fleet Step",
  description: "Faster movement.",
  nameZhHant: "輕捷步伐",
  descriptionZhHant: "移動更快。",
  stat: "moveSpeedPct",
  effectPerLevel: 0.02,
  costBase: 50,
  levelMax: META_UPGRADE_LEVEL_MAX,
  iconId: "ico_meta_agility",
};
