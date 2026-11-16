/**
 * The **`NewAbility`** upgrades (`04` §7.6, `R-10.1`). Each grants one of the
 * five non-starting standard abilities; each is data-only (`R-10.14`). The
 * `grantAbility` effect is the sole effect, as `11` §5.4 requires for this
 * category.
 */

import type { AbilityDefId } from "@/core/ids";
import type { UpgradeDef } from "./types";

/** `up_new_flame_nova` — grants `flame_nova`. */
export const newFlameNova: UpgradeDef = {
  id: "up_new_flame_nova" as UpgradeDef["id"],
  name: "Flame Nova",
  description: "A ring of fire erupts around you.",
  nameZhHant: "烈焰新星",
  descriptionZhHant: "以你為中心爆發一圈火焰。",
  iconId: "ico_flame_nova",
  category: "NewAbility",
  rarity: "Rare",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["area", "dot"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "flame_nova" as AbilityDefId }],
  classIds: ["mage"],
  fallback: false,
};

/** `up_new_frost_shard` — grants `frost_shard`. */
export const newFrostShard: UpgradeDef = {
  id: "up_new_frost_shard" as UpgradeDef["id"],
  name: "Frost Shard",
  description: "A homing splinter of ice that can freeze.",
  nameZhHant: "冰霜碎片",
  descriptionZhHant: "會追跡敵人並能凍結的冰之碎片。",
  iconId: "ico_frost_shard",
  category: "NewAbility",
  rarity: "Rare",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["element:water"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "frost_shard" as AbilityDefId }],
  classIds: ["mage"],
  fallback: false,
};

/** `up_new_voltaic_arc` — grants `voltaic_arc`. */
export const newVoltaicArc: UpgradeDef = {
  id: "up_new_voltaic_arc" as UpgradeDef["id"],
  name: "Voltaic Arc",
  description: "Lightning that leaps between foes.",
  nameZhHant: "伏特電弧",
  descriptionZhHant: "在敵人之間跳躍的閃電。",
  iconId: "ico_voltaic_arc",
  category: "NewAbility",
  rarity: "Epic",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["element:lightning"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "voltaic_arc" as AbilityDefId }],
  classIds: ["mage"],
  fallback: false,
};

/** `up_new_stone_eruption` — grants `stone_eruption`. */
export const newStoneEruption: UpgradeDef = {
  id: "up_new_stone_eruption" as UpgradeDef["id"],
  name: "Stone Eruption",
  description: "A lingering zone of jagged earth.",
  nameZhHant: "岩石爆發",
  descriptionZhHant: "尖銳碎石形成的殘留領域。",
  iconId: "ico_stone_eruption",
  category: "NewAbility",
  rarity: "Rare",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["area", "element:earth"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "stone_eruption" as AbilityDefId }],
  classIds: ["warrior"],
  fallback: false,
};

/** `up_new_umbral_darts` — grants `umbral_darts`. */
export const newUmbralDarts: UpgradeDef = {
  id: "up_new_umbral_darts" as UpgradeDef["id"],
  name: "Umbral Darts",
  description: "A fan of shadow projectiles.",
  nameZhHant: "暗影飛鏢",
  descriptionZhHant: "呈扇形發射的暗影投射物。",
  iconId: "ico_umbral_darts",
  category: "NewAbility",
  rarity: "Rare",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["element:shadow"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "umbral_darts" as AbilityDefId }],
  classIds: ["archer"],
  fallback: false,
};

/** `up_new_tide_lance` — grants `tide_lance` (`R-20.6`: a former starting ability, now a class-pool offer). */
export const newTideLance: UpgradeDef = {
  id: "up_new_tide_lance" as UpgradeDef["id"],
  name: "Tide Lance",
  description: "A piercing water lance for the weakest foe.",
  nameZhHant: "潮汐之矛",
  descriptionZhHant: "以穿透的水之長矛刺向最弱的敵人。",
  iconId: "ico_tide_lance",
  category: "NewAbility",
  rarity: "Rare",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["multiElement", "sustain"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "tide_lance" as AbilityDefId }],
  classIds: ["archer"],
  fallback: false,
};

/** `up_new_cinder_bolt` — grants `cinder_bolt` (`R-20.6`: a former starting ability, now a class-pool offer). */
export const newCinderBolt: UpgradeDef = {
  id: "up_new_cinder_bolt" as UpgradeDef["id"],
  name: "Cinder Bolt",
  description: "A bolt of embers that can set a foe alight.",
  nameZhHant: "餘燼飛彈",
  descriptionZhHant: "可能點燃敵人的餘燼飛彈。",
  iconId: "ico_cinder_bolt",
  category: "NewAbility",
  rarity: "Rare",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["element:fire", "dot"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "cinder_bolt" as AbilityDefId }],
  classIds: ["mage"],
  fallback: false,
};

/** `up_new_bramble_sweep` — grants `bramble_sweep` (`R-20.6`: a former starting ability, now a class-pool offer). */
export const newBrambleSweep: UpgradeDef = {
  id: "up_new_bramble_sweep" as UpgradeDef["id"],
  name: "Bramble Sweep",
  description: "A thorny arc that hurls foes back.",
  nameZhHant: "荊棘橫掃",
  descriptionZhHant: "將敵人擊退的尖刺扇形斬擊。",
  iconId: "ico_bramble_sweep",
  category: "NewAbility",
  rarity: "Rare",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["area", "sustain"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "bramble_sweep" as AbilityDefId }],
  classIds: ["warrior"],
  fallback: false,
};

/** The five `NewAbility` upgrades, in declaration order. */
export const NEW_ABILITY_UPGRADES: readonly UpgradeDef[] = [
  newFlameNova,
  newFrostShard,
  newVoltaicArc,
  newStoneEruption,
  newUmbralDarts,
  newTideLance,
  newCinderBolt,
  newBrambleSweep,
];
