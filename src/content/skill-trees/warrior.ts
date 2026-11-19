import { buildTree } from "./build-tree";
import { passive, signature, skill, tune } from "./spec-helpers";

/** The Warrior's tree (`21` §3, `R-22.12`). */
export const warriorTree = buildTree({
  classId: "warrior",
  startName: "Warrior's Mark",
  startNameZhHant: "戰士印記",
  directions: [
    {
      id: "wildfury",
      trunk: [
        passive("Whetted Edge", "磨鋒", "basicAttackDamagePct"),
        passive("Rising Fury", "怒火漸燃", "basicAttackSpeedPct"),
        signature(
          "Flurry Oath",
          "連斬誓",
          "up_new_thornstorm_flurry",
          tune("thornstorm_flurry", "multiHitTicksAdd", 1),
        ),
      ],
      a: [
        passive("Heavy Hands", "沉手", "critMultiplier"),
        skill("Wide Arc", "廣弧", 2, tune("cleave", "angleDegAdd", 20)),
        passive("Keen Fury", "銳怒", "critChance"),
      ],
      b: [
        passive("Hammer Grip", "錘握", "damagePct"),
        skill("Driving Blow", "推擊", 2, tune("cleave", "knockbackAdd", 1)),
        passive("Bruiser's Breath", "蠻力", "maxHealthPct"),
      ],
      keystone: { id: "sapfury", name: "Sapfury", zh: "樹液狂怒" },
    },
    {
      id: "mossguard",
      trunk: [
        passive("Old Growth", "古木", "maxHealthPct"),
        passive("Barkhide", "樹皮甲", "damageReduction"),
        signature(
          "Wheel Guard",
          "輪護",
          "up_new_wheeling_blade",
          tune("wheeling_blade", "projectileCountAdd", 1),
        ),
      ],
      a: [
        passive("Heartwood Flesh", "木心肉", "maxHealthFlat"),
        {
          name: "Rooted Resolve",
          zh: "根植決心",
          maxRank: 1,
          bundle: [
            { stat: "healthRegenPerSecond", bp: 6 },
            { stat: "maxHealthFlat", bp: 6 },
          ],
        },
        passive("Moss Mend", "苔癒", "healthRegenPerSecond"),
      ],
      b: [
        passive("Thorn Step", "荊步", "moveSpeedPct"),
        skill("Rooted Snare", "根縛", 2, tune("stone_eruption", "statusChanceAdd", 0.15)),
        passive("Briar Hide", "荊皮", "evadeChance"),
      ],
      keystone: { id: "bulwark_stance", name: "Bulwark Stance", zh: "壁壘架勢" },
    },
    {
      id: "quakeroot",
      trunk: [
        passive("Quaking Step", "震步", "areaDamagePct"),
        passive("Fault Lines", "地裂紋", "elementPct", "Earth"),
        signature(
          "Fault Oath",
          "地裂誓",
          "up_new_thornline_eruption",
          tune("thornline_eruption", "lineCountAdd", 2),
        ),
      ],
      a: [
        passive("Hard Knocks", "重擊", "damagePct"),
        skill("Bigger Quake", "巨震", 2, tune("stone_eruption", "radiusAdd", 0.5)),
        passive("Tremor Strength", "震力", "critMultiplier"),
      ],
      b: [
        passive("Heavy Footing", "穩步", "moveSpeedPct"),
        skill("Reaching Wave", "遠波", 1, tune("cleaving_wave", "piercingAdd", 2)),
        passive("Long Stride", "長步", "dashRechargePct"),
      ],
      keystone: { id: "faultbreaker", name: "Faultbreaker", zh: "斷層" },
    },
  ],
  crossings: [
    {
      id: "retaliation",
      name: "Retaliation",
      zh: "反擊",
      bundle: [
        { stat: "basicAttackDamagePct", bp: 6 },
        { stat: "damageReduction", bp: 6 },
      ],
    },
    {
      id: "rooted_fortress",
      name: "Rooted Fortress",
      zh: "根壘",
      bundle: [
        { stat: "maxHealthPct", bp: 6 },
        { stat: "elementPct", element: "Earth", bp: 6 },
      ],
    },
    {
      id: "quakeswing",
      name: "Quakeswing",
      zh: "震揮",
      bundle: [
        { stat: "areaDamagePct", bp: 6 },
        { stat: "basicAttackSpeedPct", bp: 6 },
      ],
    },
  ],
});
