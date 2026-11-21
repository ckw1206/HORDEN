import { buildTree } from "./build-tree";
import { passive, signature, skill, tune } from "./spec-helpers";

/** The Mage's tree (`21` §3, `R-22.12`). */
export const mageTree = buildTree({
  classId: "mage",
  startName: "Mage's Mark",
  startNameZhHant: "法師印記",
  directions: [
    {
      id: "pyreheart",
      trunk: [
        passive("Kindled Mind", "燃念", "areaDamagePct"),
        passive("Ember Heart", "燼心", "elementPct", "Fire"),
        signature("Ember Brand", "燼印", "up_new_flame_nova", tune("flame_nova", "radiusAdd", 1)),
      ],
      a: [
        passive("Searing Halo", "灼光環", "damagePct"),
        skill("Kindling Mote", "引火", 2, tune("ember_mote", "statusChanceAdd", 0.15)),
        passive("Pyre Focus", "焚焰專注", "elementPct", "Fire"),
      ],
      b: [
        passive("Quick Study", "速研", "skillCooldownPct"),
        skill("Twin Bolt", "雙彈", 1, tune("cinder_bolt", "projectileCountAdd", 1)),
        passive("Quicksilver Mind", "水銀心", "moveSpeedPct"),
      ],
      keystone: { id: "overcharge", name: "Overcharge", zh: "超載" },
    },
    {
      id: "rimeweaver",
      trunk: [
        passive("Deep Chill", "深寒", "elementPct", "Water"),
        passive("Creeping Rot", "蔓生腐蝕", "elementPct", "Earth"),
        signature(
          "Rime Seal",
          "霜封",
          "up_new_glacial_bloom",
          tune("glacial_bloom", "radiusAdd", 1),
        ),
      ],
      a: [
        passive("Live Wire", "活線", "elementPct", "Lightning"),
        skill("Shatterglass", "碎晶", 2, tune("frost_shard", "statusChanceAdd", 0.15)),
        passive("Cold Snap", "驟寒", "damagePct"),
      ],
      b: [
        passive("Still Waters", "靜水", "skillCooldownPct"),
        skill("Rotting Weave", "腐織", 1, tune("creeping_blight", "projectileCountAdd", 1)),
        passive("Mire Walker", "泥行者", "moveSpeedPct"),
      ],
      keystone: { id: "lingering_hex", name: "Lingering Hex", zh: "纏咒" },
    },
    {
      id: "ward",
      trunk: [
        passive("Inner Hearth", "內爐", "maxHealthPct"),
        passive("Mirror Skin", "鏡膚", "damageReduction"),
        signature(
          "Arc Ward",
          "弧盾",
          "up_new_voltaic_arc",
          tune("voltaic_arc", "statusChanceAdd", 0.15),
        ),
      ],
      a: [
        passive("Warm Embers", "餘溫", "healthRegenPerSecond"),
        {
          name: "Second Skin",
          zh: "第二層皮",
          maxRank: 1,
          bundle: [
            { stat: "damageReduction", bp: 6 },
            { stat: "maxHealthPct", bp: 6 },
          ],
        },
        passive("Stone Will", "石意", "maxHealthFlat"),
      ],
      b: [
        passive("Slippery Spell", "滑咒", "evadeChance"),
        skill("Last Light", "殘光", 2, tune("pyre_cataclysm", "cooldownMult", 0.9)),
        passive("Calm Mind", "靜心", "skillCooldownPct"),
      ],
      keystone: { id: "aegis_mind", name: "Aegis Mind", zh: "護心" },
    },
  ],
  crossings: [
    {
      id: "steam_veil",
      name: "Steam Veil",
      zh: "蒸霧",
      bundle: [
        { stat: "elementPct", element: "Fire", bp: 6 },
        { stat: "elementPct", element: "Water", bp: 6 },
      ],
    },
    {
      id: "frozen_ward",
      name: "Frozen Ward",
      zh: "霜護",
      bundle: [
        { stat: "elementPct", element: "Water", bp: 6 },
        { stat: "damageReduction", bp: 6 },
      ],
    },
    {
      id: "phoenix_hearth",
      name: "Phoenix Hearth",
      zh: "鳳爐",
      bundle: [
        { stat: "healthRegenPerSecond", bp: 6 },
        { stat: "elementPct", element: "Fire", bp: 6 },
      ],
    },
  ],
});
