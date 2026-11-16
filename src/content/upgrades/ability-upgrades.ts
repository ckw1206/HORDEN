/**
 * The eight **`AbilityUpgrade`** records (`04` §6.4/§7.6, `R-10.1`) — one per
 * standard/starting ability. Each bumps an owned ability's level by one
 * (`04` §6.3); each is data-only (`R-10.14`). The prerequisite requires the
 * ability to be owned (`R-10.10`), so an `AbilityUpgrade` is never offered for
 * an ability the build does not have.
 *
 * The records are authored explicitly, not generated, so a designer edits one
 * record without touching another — the same data-only property the ability
 * catalogue has.
 */

import type { AbilityDefId } from "@/core/ids";
import { ABILITY_LEVEL_MAX } from "@/content/abilities";
import type { UpgradeDef } from "./types";

/** Build one generic ability-upgrade record for `abilityId` (`04` §6.4). */
export function abilityUpgrade(
  slug: string,
  abilityId: string,
  name: string,
  description: string,
  nameZhHant: string,
  descriptionZhHant: string,
): UpgradeDef {
  return {
    id: `up_ability_${slug}` as UpgradeDef["id"],
    name,
    description,
    nameZhHant,
    descriptionZhHant,
    iconId: `ico_up_${slug}`,
    category: "AbilityUpgrade",
    rarity: "Common",
    maxLevel: ABILITY_LEVEL_MAX,
    compatibleTags: ["any"],
    synergyTags: [],
    prerequisites: [{ kind: "abilityOwned", ref: abilityId, value: 1 }],
    excludes: [],
    uniquePerRun: false,
    effects: [{ kind: "abilityUpgrade", abilityId: abilityId as AbilityDefId }],
    fallback: false,
  };
}

/** `up_ability_cinder_bolt` — levels up an owned `cinder_bolt`. */
export const abilityUpgradeCinderBolt = abilityUpgrade(
  "cinder_bolt",
  "cinder_bolt",
  "Cinder Bolt +",
  "Improves Cinder Bolt.",
  "餘燼飛彈 +",
  "強化餘燼飛彈。",
);
/** `up_ability_tide_lance`. */
export const abilityUpgradeTideLance = abilityUpgrade(
  "tide_lance",
  "tide_lance",
  "Tide Lance +",
  "Improves Tide Lance.",
  "潮汐之矛 +",
  "強化潮汐之矛。",
);
/** `up_ability_bramble_sweep`. */
export const abilityUpgradeBrambleSweep = abilityUpgrade(
  "bramble_sweep",
  "bramble_sweep",
  "Bramble Sweep +",
  "Improves Bramble Sweep.",
  "荊棘橫掃 +",
  "強化荊棘橫掃。",
);
/** `up_ability_flame_nova`. */
export const abilityUpgradeFlameNova = abilityUpgrade(
  "flame_nova",
  "flame_nova",
  "Flame Nova +",
  "Improves Flame Nova.",
  "烈焰新星 +",
  "強化烈焰新星。",
);
/** `up_ability_frost_shard`. */
export const abilityUpgradeFrostShard = abilityUpgrade(
  "frost_shard",
  "frost_shard",
  "Frost Shard +",
  "Improves Frost Shard.",
  "冰霜碎片 +",
  "強化冰霜碎片。",
);
/** `up_ability_voltaic_arc`. */
export const abilityUpgradeVoltaicArc = abilityUpgrade(
  "voltaic_arc",
  "voltaic_arc",
  "Voltaic Arc +",
  "Improves Voltaic Arc.",
  "伏特電弧 +",
  "強化伏特電弧。",
);
/** `up_ability_stone_eruption`. */
export const abilityUpgradeStoneEruption = abilityUpgrade(
  "stone_eruption",
  "stone_eruption",
  "Stone Eruption +",
  "Improves Stone Eruption.",
  "岩石爆發 +",
  "強化岩石爆發。",
);
/** `up_ability_umbral_darts`. */
export const abilityUpgradeUmbralDarts = abilityUpgrade(
  "umbral_darts",
  "umbral_darts",
  "Umbral Darts +",
  "Improves Umbral Darts.",
  "暗影飛鏢 +",
  "強化暗影飛鏢。",
);
/** `up_ability_swiftshot`. */
export const abilityUpgradeSwiftshot = abilityUpgrade(
  "swiftshot",
  "swiftshot",
  "Swiftshot +",
  "Improves Swiftshot.",
  "迅矢 +",
  "強化迅矢。",
);
/** `up_ability_ember_mote`. */
export const abilityUpgradeEmberMote = abilityUpgrade(
  "ember_mote",
  "ember_mote",
  "Ember Mote +",
  "Improves Ember Mote.",
  "燼火微光 +",
  "強化燼火微光。",
);
/** `up_ability_cleave`. */
export const abilityUpgradeCleave = abilityUpgrade(
  "cleave",
  "cleave",
  "Cleave +",
  "Improves Cleave.",
  "劈斬 +",
  "強化劈斬。",
);

/** The ability-upgrade records, in declaration order. */
export const ABILITY_UPGRADES: readonly UpgradeDef[] = [
  abilityUpgradeCinderBolt,
  abilityUpgradeTideLance,
  abilityUpgradeBrambleSweep,
  abilityUpgradeFlameNova,
  abilityUpgradeFrostShard,
  abilityUpgradeVoltaicArc,
  abilityUpgradeStoneEruption,
  abilityUpgradeUmbralDarts,
  abilityUpgradeSwiftshot,
  abilityUpgradeEmberMote,
  abilityUpgradeCleave,
];
