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
  description:
    "Every 6 s, a ring of fire bursts around you (6 m radius) and may burn foes. The ground keeps burning for 3 s.",
  nameZhHant: "烈焰新星",
  descriptionZhHant:
    "每 6 秒以你為中心爆發半徑 6 公尺的火環，並可能點燃敵人；地面會持續燃燒 3 秒。",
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
  description: "Every 1.6 s, fires a homing ice shard at the nearest foe. It can freeze (20%).",
  nameZhHant: "冰霜碎片",
  descriptionZhHant: "每 1.6 秒向最近的敵人射出一枚追蹤冰片，有 20% 機率凍結。",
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
  description:
    "Every 1.8 s, lightning hits the nearest foe, then jumps to up to 3 more foes within 5 m. It can shock (50%).",
  nameZhHant: "伏特電弧",
  descriptionZhHant:
    "每 1.8 秒以閃電擊中最近的敵人，再跳向 5 公尺內最多 3 名敵人，有 50% 機率電擊。",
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

/** `up_new_thunderfall` — grants `thunderfall`. */
export const newThunderfall: UpgradeDef = {
  id: "up_new_thunderfall" as UpgradeDef["id"],
  name: "Thunderfall",
  description: "Lightning falls from the sky on the nearest foes.",
  nameZhHant: "雷電術",
  descriptionZhHant: "閃電從天而降，轟擊最近的敵人。",
  iconId: "ico_thunderfall",
  category: "NewAbility",
  rarity: "Epic",
  maxLevel: 1,
  compatibleTags: ["any"],
  synergyTags: ["element:lightning", "area"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "thunderfall" as AbilityDefId }],
  classIds: ["mage"],
  fallback: false,
};

/** `up_new_stone_eruption` — grants `stone_eruption`. */
export const newStoneEruption: UpgradeDef = {
  id: "up_new_stone_eruption" as UpgradeDef["id"],
  name: "Stone Eruption",
  description:
    "Every 7 s, the ground within 14 m splits into a 3.5 m field of stone that hurts foes inside for 3 s and can slow them (30%).",
  nameZhHant: "岩石爆發",
  descriptionZhHant:
    "每 7 秒使 14 公尺內的地面裂開，形成半徑 3.5 公尺的岩石領域，持續 3 秒傷害其中的敵人，並有 30% 機率減速。",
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
  description: "Every 1.5 s, fires 3 shadow darts in a fan at a random foe in range.",
  nameZhHant: "暗影飛鏢",
  descriptionZhHant: "每 1.5 秒朝範圍內的隨機敵人呈扇形射出 3 枚暗影飛鏢。",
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
  description:
    "Every 1.25 s, throws a water lance at the weakest foe within 15 m. It pierces 2 foes and can slow (40%).",
  nameZhHant: "潮汐之矛",
  descriptionZhHant:
    "每 1.25 秒向 15 公尺內最虛弱的敵人投出水之長矛，可穿透 2 名敵人，有 40% 機率減速。",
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
  name: "Blaze Pillar",
  description:
    "Every 1.1 s, jets a fast column of flame at the nearest foe within 16 m. It can burn (35%).",
  nameZhHant: "烈焰火柱",
  descriptionZhHant: "每 1.1 秒向 16 公尺內最近的敵人射出一道疾速火柱，有 35% 機率點燃。",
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
  description:
    "Every 1.4 s, sweeps a thorny arc in front of you. It knocks foes back and can stun (25%).",
  nameZhHant: "荊棘橫掃",
  descriptionZhHant: "每 1.4 秒在你前方掃出一道尖刺扇形，擊退敵人，有 25% 機率暈眩。",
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

/** `up_new_skyfall_volley` — grants `skyfall_volley` (`R-21.1`, `R-21.11`). */
export const newSkyfallVolley: UpgradeDef = {
  id: "up_new_skyfall_volley" as UpgradeDef["id"],
  name: "Skyfall Volley",
  description:
    "Every 7 s, arrows rain for 1.5 s on the thickest cluster of foes within 16 m (4.5 m radius).",
  nameZhHant: "天墜箭雨",
  descriptionZhHant: "每 7 秒在 16 公尺內敵人最密集處降下箭雨，持續 1.5 秒（半徑 4.5 公尺）。",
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
  description:
    "Every 8 s, ice blooms for 2 s on foes within 15 m (5 m radius). It slows them and can freeze (25%).",
  nameZhHant: "冰川綻放",
  descriptionZhHant:
    "每 8 秒在 15 公尺內的敵群上綻放冰花，持續 2 秒（半徑 5 公尺），使敵人減速，有 25% 機率凍結。",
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
  description:
    "Every 1.8 s, a homing spore poisons the nearest foe. When it dies, the poison spreads to nearby foes.",
  nameZhHant: "蔓延枯萎",
  descriptionZhHant:
    "每 1.8 秒射出追蹤孢子使最近的敵人中毒；該敵人死亡時，毒素會蔓延到附近的敵人。",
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
  description: "Every 4 s, four quick cuts hit the foes in front of you and knock them back.",
  nameZhHant: "棘嵐連斬",
  descriptionZhHant: "每 4 秒向你前方連斬 4 次，擊退敵人。",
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
  description: "Every 3.5 s, three waves of force fan out ahead. Each pierces up to 4 foes.",
  nameZhHant: "劈浪劍氣",
  descriptionZhHant: "每 3.5 秒向前扇形劈出 3 道劍氣，每道最多穿透 4 名敵人。",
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
  description:
    "Every 3 s, throws a blade up to 10 m ahead. It turns back and cuts foes again on the way home.",
  nameZhHant: "迴旋刃",
  descriptionZhHant: "每 3 秒向前擲出刃片（最遠 10 公尺），折返時會再次切割敵人。",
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
  description:
    "Every 6 s, 6 thorn bursts erupt in a line along your aim. Foes hit are slowed (30%).",
  nameZhHant: "荊線地刺",
  descriptionZhHant: "每 6 秒沿瞄準方向連續竄出 6 次地刺，被擊中的敵人有 30% 機率減速。",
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
  newThunderfall,
  newStoneEruption,
  newUmbralDarts,
  newTideLance,
  newCinderBolt,
  newBrambleSweep,
  newSkyfallVolley,
  newGlacialBloom,
  newCreepingBlight,
  newThornstormFlurry,
  newCleavingWave,
  newWheelingBlade,
  newThornlineEruption,
];
