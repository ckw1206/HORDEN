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

/** `up_new_rime_arrow` — grants `rime_arrow` (`R-21.1`, `R-21.11`). */
export const newRimeArrow: UpgradeDef = {
  id: "up_new_rime_arrow" as UpgradeDef["id"],
  name: "Rime Arrow",
  description: "A frost-tipped arrow that freezes.",
  nameZhHant: "霜凝箭",
  descriptionZhHant: "會凍結敵人的霜寒箭矢。",
  iconId: "ico_rime_arrow",
  category: "NewAbility",
  rarity: "Rare",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["element:water"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "rime_arrow" as AbilityDefId }],
  classIds: ["archer"],
  fallback: false,
};

/** `up_new_ember_arrow` — grants `ember_arrow` (`R-21.1`, `R-21.11`). */
export const newEmberArrow: UpgradeDef = {
  id: "up_new_ember_arrow" as UpgradeDef["id"],
  name: "Cinderfletch Arrow",
  description: "An arrow that sets foes alight.",
  nameZhHant: "燼羽箭",
  descriptionZhHant: "會點燃敵人的箭矢。",
  iconId: "ico_ember_arrow",
  category: "NewAbility",
  rarity: "Rare",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["element:fire", "dot"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "ember_arrow" as AbilityDefId }],
  classIds: ["archer"],
  fallback: false,
};

/** `up_new_storm_arrow` — grants `storm_arrow` (`R-21.1`, `R-21.11`). */
export const newStormArrow: UpgradeDef = {
  id: "up_new_storm_arrow" as UpgradeDef["id"],
  name: "Stormfletch Arrow",
  description: "A shocking arrow that bounces between foes.",
  nameZhHant: "雷羽箭",
  descriptionZhHant: "在敵人之間彈跳的電擊箭矢。",
  iconId: "ico_storm_arrow",
  category: "NewAbility",
  rarity: "Rare",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["element:lightning"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "storm_arrow" as AbilityDefId }],
  classIds: ["archer"],
  fallback: false,
};

/** `up_new_venom_arrow` — grants `venom_arrow` (`R-21.1`, `R-21.11`). */
export const newVenomArrow: UpgradeDef = {
  id: "up_new_venom_arrow" as UpgradeDef["id"],
  name: "Blightfletch Arrow",
  description: "A poisoned arrow.",
  nameZhHant: "枯羽箭",
  descriptionZhHant: "淬毒的箭矢。",
  iconId: "ico_venom_arrow",
  category: "NewAbility",
  rarity: "Rare",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["element:earth", "dot"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "venom_arrow" as AbilityDefId }],
  classIds: ["archer"],
  fallback: false,
};

/** `up_new_skyfall_volley` — grants `skyfall_volley` (`R-21.1`, `R-21.11`). */
export const newSkyfallVolley: UpgradeDef = {
  id: "up_new_skyfall_volley" as UpgradeDef["id"],
  name: "Skyfall Volley",
  description: "A rain of arrows on a cluster of foes.",
  nameZhHant: "天墜箭雨",
  descriptionZhHant: "向敵群傾瀉的箭雨。",
  iconId: "ico_skyfall_volley",
  category: "NewAbility",
  rarity: "Rare",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["area", "element:physical"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "skyfall_volley" as AbilityDefId }],
  classIds: ["archer"],
  fallback: false,
};

/** `up_new_glacial_bloom` — grants `glacial_bloom` (`R-21.1`, `R-21.11`). */
export const newGlacialBloom: UpgradeDef = {
  id: "up_new_glacial_bloom" as UpgradeDef["id"],
  name: "Glacial Bloom",
  description: "A field of ice that freezes and slows.",
  nameZhHant: "冰川綻放",
  descriptionZhHant: "凍結並減速敵人的冰之領域。",
  iconId: "ico_glacial_bloom",
  category: "NewAbility",
  rarity: "Rare",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["area", "element:water"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "glacial_bloom" as AbilityDefId }],
  classIds: ["mage"],
  fallback: false,
};

/** `up_new_creeping_blight` — grants `creeping_blight` (`R-21.1`, `R-21.11`). */
export const newCreepingBlight: UpgradeDef = {
  id: "up_new_creeping_blight" as UpgradeDef["id"],
  name: "Creeping Blight",
  description: "A spore whose poison spreads on death.",
  nameZhHant: "蔓延枯萎",
  descriptionZhHant: "毒素會在死亡時蔓延的孢子。",
  iconId: "ico_creeping_blight",
  category: "NewAbility",
  rarity: "Rare",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["element:earth", "dot"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "creeping_blight" as AbilityDefId }],
  classIds: ["mage"],
  fallback: false,
};

/** `up_new_thornstorm_flurry` — grants `thornstorm_flurry` (`R-21.1`, `R-21.11`). */
export const newThornstormFlurry: UpgradeDef = {
  id: "up_new_thornstorm_flurry" as UpgradeDef["id"],
  name: "Thornstorm Flurry",
  description: "A rapid flurry of cuts.",
  nameZhHant: "棘嵐連斬",
  descriptionZhHant: "快速的連續斬擊。",
  iconId: "ico_thornstorm_flurry",
  category: "NewAbility",
  rarity: "Rare",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["area", "element:physical"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "thornstorm_flurry" as AbilityDefId }],
  classIds: ["warrior"],
  fallback: false,
};

/** `up_new_cleaving_wave` — grants `cleaving_wave` (`R-21.1`, `R-21.11`). */
export const newCleavingWave: UpgradeDef = {
  id: "up_new_cleaving_wave" as UpgradeDef["id"],
  name: "Cleaving Wave",
  description: "Waves of force that pierce.",
  nameZhHant: "劈浪劍氣",
  descriptionZhHant: "穿透敵人的劍氣。",
  iconId: "ico_cleaving_wave",
  category: "NewAbility",
  rarity: "Rare",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["element:physical"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "cleaving_wave" as AbilityDefId }],
  classIds: ["warrior"],
  fallback: false,
};

/** `up_new_wheeling_blade` — grants `wheeling_blade` (`R-21.1`, `R-21.11`). */
export const newWheelingBlade: UpgradeDef = {
  id: "up_new_wheeling_blade" as UpgradeDef["id"],
  name: "Wheeling Blade",
  description: "A blade that cuts out and back.",
  nameZhHant: "迴旋刃",
  descriptionZhHant: "往返切割的迴旋刃片。",
  iconId: "ico_wheeling_blade",
  category: "NewAbility",
  rarity: "Rare",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["element:physical"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "wheeling_blade" as AbilityDefId }],
  classIds: ["warrior"],
  fallback: false,
};

/** `up_new_thornline_eruption` — grants `thornline_eruption` (`R-21.1`, `R-21.11`). */
export const newThornlineEruption: UpgradeDef = {
  id: "up_new_thornline_eruption" as UpgradeDef["id"],
  name: "Thornline Eruption",
  description: "A line of erupting thorns.",
  nameZhHant: "荊線地刺",
  descriptionZhHant: "一整排竄出的地刺。",
  iconId: "ico_thornline_eruption",
  category: "NewAbility",
  rarity: "Rare",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["area", "element:earth"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "thornline_eruption" as AbilityDefId }],
  classIds: ["warrior"],
  fallback: false,
};

/** Every `NewAbility` upgrade, in declaration order. */
export const NEW_ABILITY_UPGRADES: readonly UpgradeDef[] = [
  newFlameNova,
  newFrostShard,
  newVoltaicArc,
  newStoneEruption,
  newUmbralDarts,
  newTideLance,
  newCinderBolt,
  newBrambleSweep,
  newRimeArrow,
  newEmberArrow,
  newStormArrow,
  newVenomArrow,
  newSkyfallVolley,
  newGlacialBloom,
  newCreepingBlight,
  newThornstormFlurry,
  newCleavingWave,
  newWheelingBlade,
  newThornlineEruption,
];
