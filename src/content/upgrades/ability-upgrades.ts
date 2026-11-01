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
): UpgradeDef {
  return {
    id: `up_ability_${slug}` as UpgradeDef["id"],
    name,
    description,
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
);
/** `up_ability_tide_lance`. */
export const abilityUpgradeTideLance = abilityUpgrade(
  "tide_lance",
  "tide_lance",
  "Tide Lance +",
  "Improves Tide Lance.",
);
/** `up_ability_bramble_sweep`. */
export const abilityUpgradeBrambleSweep = abilityUpgrade(
  "bramble_sweep",
  "bramble_sweep",
  "Bramble Sweep +",
  "Improves Bramble Sweep.",
);
/** `up_ability_flame_nova`. */
export const abilityUpgradeFlameNova = abilityUpgrade(
  "flame_nova",
  "flame_nova",
  "Flame Nova +",
  "Improves Flame Nova.",
);
/** `up_ability_frost_shard`. */
export const abilityUpgradeFrostShard = abilityUpgrade(
  "frost_shard",
  "frost_shard",
  "Frost Shard +",
  "Improves Frost Shard.",
);
/** `up_ability_voltaic_arc`. */
export const abilityUpgradeVoltaicArc = abilityUpgrade(
  "voltaic_arc",
  "voltaic_arc",
  "Voltaic Arc +",
  "Improves Voltaic Arc.",
);
/** `up_ability_stone_eruption`. */
export const abilityUpgradeStoneEruption = abilityUpgrade(
  "stone_eruption",
  "stone_eruption",
  "Stone Eruption +",
  "Improves Stone Eruption.",
);
/** `up_ability_umbral_darts`. */
export const abilityUpgradeUmbralDarts = abilityUpgrade(
  "umbral_darts",
  "umbral_darts",
  "Umbral Darts +",
  "Improves Umbral Darts.",
);

/** The eight ability-upgrade records, in declaration order. */
export const ABILITY_UPGRADES: readonly UpgradeDef[] = [
  abilityUpgradeCinderBolt,
  abilityUpgradeTideLance,
  abilityUpgradeBrambleSweep,
  abilityUpgradeFlameNova,
  abilityUpgradeFrostShard,
  abilityUpgradeVoltaicArc,
  abilityUpgradeStoneEruption,
  abilityUpgradeUmbralDarts,
];
