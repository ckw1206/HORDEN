import { META_UPGRADE_LEVEL_MAX } from "../constants";
import type { MetaUpgradeDef } from "../types";

/** `R-15.5` (price and effect per level), `R-15.13` (the stat it feeds). */
export const power: MetaUpgradeDef = {
  id: "power",
  displayName: "Kindled Strength",
  description: "More damage dealt.",
  nameZhHant: "熾燃之力",
  descriptionZhHant: "造成更多傷害。",
  stat: "damagePct",
  effectPerLevel: 0.03,
  costBase: 50,
  levelMax: META_UPGRADE_LEVEL_MAX,
  iconId: "ico_meta_power",
};
