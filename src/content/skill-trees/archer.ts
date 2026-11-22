import { buildTree } from "./build-tree";
import { ARROW_ATTRIBUTE_ACTIVE } from "@/content/arrow-attributes";
import { bundle, passive, signature, skill, stat, tune, tuneAttribute } from "./spec-helpers";

/** The Archer's tree (`21` §3, `R-22.12`). */
export const archerTree = buildTree({
  classId: "archer",
  startName: "Archer's Mark",
  startNameZhHant: "弓手印記",
  directions: [
    {
      id: "quickdraw",
      trunk: [
        passive("Fletcher's Pace", "製箭者之速", "basicAttackSpeedPct"),
        passive("Hawk Eye", "鷹眼", "critChance"),
        signature(
          "Dart Pouch",
          "飛鏢袋",
          "up_new_umbral_darts",
          tune("umbral_darts", "projectileCountAdd", 1),
        ),
      ],
      a: [
        passive("Keen Heads", "利鏃", "basicAttackDamagePct"),
        skill("Barbed Flight", "倒鉤飛矢", 1, tune("swiftshot", "piercingAdd", 1)),
        passive("Long Draw", "長弓拉滿", "critMultiplier"),
      ],
      b: [
        passive("Nimble Fingers", "靈指", "skillCooldownPct"),
        skill("Twin Nock", "雙搭", 1, tune("swiftshot", "projectileCountAdd", 1)),
        passive("Light Hands", "輕手", "moveSpeedPct"),
      ],
      keystone: { id: "hair_trigger", name: "Hair Trigger", zh: "一觸即發" },
    },
    {
      id: "skysquall",
      trunk: [
        passive("Cinder Fletching", "燼羽", "elementPct", "Fire"),
        passive("Rime Fletching", "霜羽", "elementPct", "Water"),
        signature(
          "Sky Quiver",
          "天穹箭袋",
          "up_new_skyfall_volley",
          tune("skyfall_volley", "radiusAdd", 1),
        ),
      ],
      a: [
        passive("Storm Fletching", "雷羽", "elementPct", "Lightning"),
        skill(
          "Tempest Quiver",
          "風暴箭袋",
          2,
          tuneAttribute(ARROW_ATTRIBUTE_ACTIVE, "statusChanceAdd", 0.1),
        ),
        passive("Blight Fletching", "枯羽", "elementPct", "Earth"),
      ],
      b: [
        passive("Wide Pattern", "廣陣", "areaDamagePct"),
        skill("Chain Fletching", "連鎖羽", 2, tuneAttribute("lightning", "bounceCountAdd", 1)),
        passive("Steady Rain", "綿雨", "skillCooldownPct"),
      ],
      keystone: { id: "splinterfletch", name: "Splinterfletch", zh: "裂羽" },
    },
    {
      id: "driftwind",
      trunk: [
        passive("Light Step", "輕步", "moveSpeedPct"),
        passive("Sidestep", "側步", "evadeChance"),
        signature(
          "Riptide Lance",
          "逆潮之矛",
          "up_new_tide_lance",
          tune("tide_lance", "rangeAdd", 2),
        ),
      ],
      a: [
        passive("Quick Recovery", "迅復", "dashRechargePct"),
        skill("Gale Discipline", "疾風紀律", 2, tune("quickening_gale", "cooldownMult", 0.9)),
        passive("Marked Step", "標記步", "critChance"),
      ],
      b: [
        passive("Hardy", "強韌", "maxHealthPct"),
        bundle("Second Wind", "再起之息", stat("maxHealthPct"), stat("healthRegenPerSecond")),
        passive("Mist Cloak", "霧披", "damageReduction"),
      ],
      keystone: { id: "thistledrift", name: "Thistledrift", zh: "飄絮" },
    },
  ],
  crossings: [
    {
      id: "hail_of_needles",
      name: "Hail of Needles",
      zh: "針雨",
      bundle: [
        { stat: "basicAttackSpeedPct", bp: 6 },
        { stat: "areaDamagePct", bp: 6 },
      ],
    },
    {
      id: "stormrunner",
      name: "Stormrunner",
      zh: "風暴行者",
      bundle: [
        { stat: "elementPct", element: "Lightning", bp: 6 },
        { stat: "moveSpeedPct", bp: 6 },
      ],
    },
    {
      id: "skirmishers_rhythm",
      name: "Skirmisher's Rhythm",
      zh: "游擊節奏",
      bundle: [
        { stat: "critChance", bp: 6 },
        { stat: "dashRechargePct", bp: 6 },
      ],
    },
  ],
});
