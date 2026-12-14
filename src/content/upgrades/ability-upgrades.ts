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
  "Blaze Pillar +",
  "Level up Blaze Pillar (+1 level). Needs it equipped.",
  "烈焰火柱 +",
  "提升烈焰火柱的等級（+1 級）。需已裝備該技能。",
);
/** `up_ability_tide_lance`. */
export const abilityUpgradeTideLance = abilityUpgrade(
  "tide_lance",
  "tide_lance",
  "Tide Lance +",
  "Level up Tide Lance (+1 level). Needs it equipped.",
  "潮汐之矛 +",
  "提升潮汐之矛的等級（+1 級）。需已裝備該技能。",
);
/** `up_ability_bramble_sweep`. */
export const abilityUpgradeBrambleSweep = abilityUpgrade(
  "bramble_sweep",
  "bramble_sweep",
  "Bramble Sweep +",
  "Level up Bramble Sweep (+1 level). Needs it equipped.",
  "荊棘橫掃 +",
  "提升荊棘橫掃的等級（+1 級）。需已裝備該技能。",
);
/** `up_ability_flame_nova`. */
export const abilityUpgradeFlameNova = abilityUpgrade(
  "flame_nova",
  "flame_nova",
  "Flame Nova +",
  "Level up Flame Nova (+1 level). Needs it equipped.",
  "烈焰新星 +",
  "提升烈焰新星的等級（+1 級）。需已裝備該技能。",
);
/** `up_ability_frost_shard`. */
export const abilityUpgradeFrostShard = abilityUpgrade(
  "frost_shard",
  "frost_shard",
  "Frost Shard +",
  "Level up Frost Shard (+1 level). Needs it equipped.",
  "冰霜碎片 +",
  "提升冰霜碎片的等級（+1 級）。需已裝備該技能。",
);
/** `up_ability_voltaic_arc`. */
export const abilityUpgradeVoltaicArc = abilityUpgrade(
  "voltaic_arc",
  "voltaic_arc",
  "Voltaic Arc +",
  "Level up Voltaic Arc (+1 level). Needs it equipped.",
  "伏特電弧 +",
  "提升伏特電弧的等級（+1 級）。需已裝備該技能。",
);
/** `up_ability_stone_eruption`. */
export const abilityUpgradeStoneEruption = abilityUpgrade(
  "stone_eruption",
  "stone_eruption",
  "Stone Eruption +",
  "Level up Stone Eruption (+1 level). Needs it equipped.",
  "岩石爆發 +",
  "提升岩石爆發的等級（+1 級）。需已裝備該技能。",
);
/** `up_ability_umbral_darts`. */
export const abilityUpgradeUmbralDarts = abilityUpgrade(
  "umbral_darts",
  "umbral_darts",
  "Umbral Darts +",
  "Level up Umbral Darts (+1 level). Needs it equipped.",
  "暗影飛鏢 +",
  "提升暗影飛鏢的等級（+1 級）。需已裝備該技能。",
);
/** `up_ability_swiftshot`. */
export const abilityUpgradeSwiftshot = abilityUpgrade(
  "swiftshot",
  "swiftshot",
  "Swiftshot +",
  "Level up Swiftshot (+1 level). Needs it equipped.",
  "迅矢 +",
  "提升迅矢的等級（+1 級）。需已裝備該技能。",
);
/** `up_ability_ember_mote`. */
export const abilityUpgradeEmberMote = abilityUpgrade(
  "ember_mote",
  "ember_mote",
  "Ember Mote +",
  "Level up Ember Mote (+1 level). Needs it equipped.",
  "燼火微光 +",
  "提升燼火微光的等級（+1 級）。需已裝備該技能。",
);
/** `up_ability_cleave`. */
export const abilityUpgradeCleave = abilityUpgrade(
  "cleave",
  "cleave",
  "Cleave +",
  "Level up Cleave (+1 level). Needs it equipped.",
  "劈斬 +",
  "提升劈斬的等級（+1 級）。需已裝備該技能。",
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
