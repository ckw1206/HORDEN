import { META_UPGRADE_LEVEL_MAX } from "../constants";
import type { MetaUpgradeDef } from "../types";

/** `R-15.5` (price and effect per level), `R-15.13` (the stat it feeds). */
export const precision: MetaUpgradeDef = {
  id: "precision",
  displayName: "Keen Eye",
  description: "A higher chance to land a critical hit.",
  nameZhHant: "敏銳之眼",
  descriptionZhHant: "提高造成爆擊的機率。",
  stat: "critChance",
  effectPerLevel: 0.015,
  costBase: 60,
  levelMax: META_UPGRADE_LEVEL_MAX,
  iconId: "ico_meta_precision",
};
