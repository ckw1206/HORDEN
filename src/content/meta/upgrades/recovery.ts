import { META_UPGRADE_LEVEL_MAX } from "../constants";
import type { MetaUpgradeDef } from "../types";

/** `R-15.5` (price and effect per level), `R-15.13` (the stat it feeds). */
export const recovery: MetaUpgradeDef = {
  id: "recovery",
  displayName: "Mending Touch",
  description: "Healing restores more.",
  nameZhHant: "治癒之觸",
  descriptionZhHant: "治療恢復更多生命。",
  stat: "healingEffectivenessPct",
  effectPerLevel: 0.05,
  costBase: 40,
  levelMax: META_UPGRADE_LEVEL_MAX,
  iconId: "ico_meta_recovery",
};
