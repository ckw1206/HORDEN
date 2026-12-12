/**
 * `content/upgrades` — the `UpgradeDef` catalogue barrel (`04` §7, `11` §5.4,
 * L1). It re-exports the record type, its nested shapes, the rulebook constants
 * and the loaded catalogue list, and owns the one `id → UpgradeDef` map.
 *
 * **Adding an upgrade is a data-only change** (`R-10.14`): one new record file
 * plus one import and one array element here. Nothing in `sim` is touched — an
 * upgrade is applied only through the effect union the sim's `UpgradeSystem`
 * reads.
 *
 * The catalogue covers all five of `R-10.1`'s categories and all four of
 * `R-10.2`'s rarities. The list order is declaration order and is not a
 * gameplay order; offer ordering is `R-10.5`'s (ascending `upgradeDefId`) and
 * lives in `sim/upgrades`' offer generator, not here.
 */

import type { UpgradeDef } from "./types";
import { ABILITY_UPGRADES } from "./ability-upgrades";
import { ARROW_ATTRIBUTE_UPGRADES } from "./arrow-attributes";
import { ATTRIBUTE_UPGRADES } from "./attributes";
import { FALLBACK_UPGRADES } from "./fallbacks";
import { NEW_ABILITY_UPGRADES } from "./new-abilities";
import { SPECIAL_UPGRADES } from "./specials";

import { broodroot } from "./broodroot";
import { flameCore } from "./flame-core";
import { keenEdge } from "./keen-edge";
import { stoneSkin } from "./stone-skin";
import { swiftStride } from "./swift-stride";
import { windstep } from "./windstep";
import { emberAttunement, rootAttunement, tideAttunement } from "./creature-traits";

export type {
  Prerequisite,
  StatModifierMode,
  TriggerEffect,
  UpgradeDef,
  UpgradeEffect,
} from "./types";

export {
  ATTRIBUTE_LEVEL_MAX,
  FALLBACK_UPGRADE_IDS,
  MVP_PASSIVE_UPGRADE_COUNT,
  MVP_STANDARD_ABILITY_COUNT,
  PASSIVE_LEVEL_MAX,
  SWIFT_STRIDE_DASH_DISTANCE_PCT_PER_LEVEL,
  SWIFT_STRIDE_DASH_RECHARGE_PCT_PER_LEVEL,
  SPECIAL_LEVEL_MAX,
} from "./constants";

// The individual records, so a consumer (or a test) can name one directly.
export { abilityUpgrade, abilityUpgrade as makeAbilityUpgrade } from "./ability-upgrades";
export {
  abilityUpgradeBrambleSweep,
  abilityUpgradeCinderBolt,
  abilityUpgradeCleave,
  abilityUpgradeEmberMote,
  abilityUpgradeFlameNova,
  abilityUpgradeFrostShard,
  abilityUpgradeStoneEruption,
  abilityUpgradeSwiftshot,
  abilityUpgradeTideLance,
  abilityUpgradeUmbralDarts,
  abilityUpgradeVoltaicArc,
} from "./ability-upgrades";
export { attrArea, attrCrit, attrDamage, attrMaxHealth, attrMoveSpeed } from "./attributes";
export { fallbackHeal } from "./fallbacks";
export { broodroot } from "./broodroot";
export { flameCore } from "./flame-core";
export { keenEdge } from "./keen-edge";
export { stoneSkin } from "./stone-skin";
export { swiftStride } from "./swift-stride";
export { windstep } from "./windstep";
export { emberAttunement, rootAttunement, tideAttunement } from "./creature-traits";
export {
  newBrambleSweep,
  newCinderBolt,
  newFlameNova,
  newFrostShard,
  newStoneEruption,
  newTideLance,
  newUmbralDarts,
  newVoltaicArc,
  newThunderfall,
  newSkyfallVolley,
  newGlacialBloom,
  newCreepingBlight,
  newThornstormFlurry,
  newCleavingWave,
  newWheelingBlade,
  newThornlineEruption,
} from "./new-abilities";
export { evoInfernoMaelstromUpgrade } from "./specials";
export { ABILITY_UPGRADES } from "./ability-upgrades";
export { ARROW_ATTRIBUTE_RARITY, ARROW_ATTRIBUTE_UPGRADES } from "./arrow-attributes";
export { ATTRIBUTE_UPGRADES } from "./attributes";
export { FALLBACK_UPGRADES } from "./fallbacks";
export { NEW_ABILITY_UPGRADES } from "./new-abilities";
export { SPECIAL_UPGRADES } from "./specials";

/** The five MVP passive upgrades, in declaration order (`R-10.15`). */
export const PASSIVE_UPGRADES: readonly UpgradeDef[] = [
  flameCore,
  keenEdge,
  swiftStride,
  stoneSkin,
  broodroot,
];

/** The class-gated passives (`R-21.11`, `R-21.12`); `R-10.15`'s count does not include them. */
export const CLASS_PASSIVE_UPGRADES: readonly UpgradeDef[] = [windstep];

/** The three always-on creature passives (D-668); applied at run start, never offered. */
export const CREATURE_TRAIT_UPGRADES: readonly UpgradeDef[] = [
  emberAttunement,
  tideAttunement,
  rootAttunement,
];

/** Every authored upgrade record, in declaration order. */
export const UPGRADE_DEFS: readonly UpgradeDef[] = [
  ...ABILITY_UPGRADES,
  ...NEW_ABILITY_UPGRADES,
  ...ATTRIBUTE_UPGRADES,
  ...PASSIVE_UPGRADES,
  ...CLASS_PASSIVE_UPGRADES,
  ...CREATURE_TRAIT_UPGRADES,
  ...SPECIAL_UPGRADES,
  ...ARROW_ATTRIBUTE_UPGRADES,
  ...FALLBACK_UPGRADES,
];

/**
 * Build the `id → UpgradeDef` map the content registry stores. Keying by the
 * record's own `id` (not by array position) is what makes a lookup independent
 * of iteration order (`AGENTS.md` §4: no `Map`/object-key order dependence).
 */
export function upgradesById(defs: readonly UpgradeDef[] = UPGRADE_DEFS): Map<string, UpgradeDef> {
  const byId = new Map<string, UpgradeDef>();
  for (const def of defs) {
    byId.set(def.id, def);
  }
  return byId;
}

/**
 * Each record paired with the content file it was authored in, so the load-time
 * validator can name **the content file** in a diagnostic (`AGENTS.md` §4).
 * Records are grouped by kind in a few files, so the file is not derivable from
 * the id and is stated here instead.
 */
export const UPGRADE_SOURCES: readonly { readonly file: string; readonly def: UpgradeDef }[] =
  UPGRADE_DEFS.map((def) => ({ file: `content/upgrades/${sourceSlug(def)}.ts`, def }));

/** The authored file a record lives in, by catalogue group. */
function sourceSlug(def: UpgradeDef): string {
  if (ATTRIBUTE_UPGRADES.includes(def)) return "attributes";
  if (ABILITY_UPGRADES.includes(def)) return "ability-upgrades";
  if (NEW_ABILITY_UPGRADES.includes(def)) return "new-abilities";
  if (SPECIAL_UPGRADES.includes(def)) return "specials";
  if (ARROW_ATTRIBUTE_UPGRADES.includes(def)) return "arrow-attributes";
  if (FALLBACK_UPGRADES.includes(def)) return "fallbacks";
  if (CREATURE_TRAIT_UPGRADES.includes(def)) return "creature-traits";
  return def.id as string;
}
