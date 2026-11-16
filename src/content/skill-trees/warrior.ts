import { buildTree } from "./build-tree";

/** The Warrior's tree (`21` §3.2–§3.4, `R-22.1`). */
export const warriorTree = buildTree({
  classId: "warrior",
  startName: "Warrior's Mark",
  startNameZhHant: "戰士印記",
  branches: [
    {
      id: "wildfury",
      theme: [
        { stat: "basicAttackSpeedPct" },
        { stat: "basicAttackDamagePct" },
        { stat: "critMultiplier" },
      ],
      blooms: [
        {
          name: "Whetted Edge",
          nameZhHant: "磨鋒",
          entries: [
            { stat: "basicAttackDamagePct", bp: 8 },
            { stat: "critChance", bp: 4 },
          ],
        },
        {
          name: "Rising Fury",
          nameZhHant: "怒火漸燃",
          entries: [
            { stat: "basicAttackSpeedPct", bp: 8 },
            { stat: "damagePct", bp: 4 },
          ],
        },
        {
          name: "Heavy Hands",
          nameZhHant: "沉手",
          entries: [
            { stat: "basicAttackDamagePct", bp: 6 },
            { stat: "critMultiplier", bp: 6 },
          ],
        },
      ],
      heartwood: { id: "sapfury", name: "Sapfury", nameZhHant: "樹液狂怒" },
    },
    {
      id: "mossguard",
      theme: [{ stat: "maxHealthPct" }, { stat: "damageReduction" }, { stat: "maxHealthFlat" }],
      blooms: [
        {
          name: "Old Growth",
          nameZhHant: "古木",
          entries: [
            { stat: "maxHealthPct", bp: 8 },
            { stat: "healthRegenPerSecond", bp: 4 },
          ],
        },
        {
          name: "Barkhide",
          nameZhHant: "樹皮甲",
          entries: [
            { stat: "damageReduction", bp: 8 },
            { stat: "maxHealthFlat", bp: 4 },
          ],
        },
        {
          name: "Unbroken",
          nameZhHant: "不屈",
          entries: [
            { stat: "maxHealthPct", bp: 6 },
            { stat: "damageReduction", bp: 6 },
          ],
        },
      ],
      heartwood: { id: "bulwark_stance", name: "Bulwark Stance", nameZhHant: "壁壘架勢" },
    },
    {
      id: "quakeroot",
      theme: [
        { stat: "areaDamagePct" },
        { stat: "elementPct", element: "Earth" },
        { stat: "damagePct" },
      ],
      blooms: [
        {
          name: "Quaking Step",
          nameZhHant: "震步",
          entries: [
            { stat: "areaDamagePct", bp: 8 },
            { stat: "moveSpeedPct", bp: 4 },
          ],
        },
        {
          name: "Fault Lines",
          nameZhHant: "地裂紋",
          entries: [
            { stat: "elementPct", element: "Earth", bp: 6 },
            { stat: "areaDamagePct", bp: 6 },
          ],
        },
      ],
    },
  ],
});
