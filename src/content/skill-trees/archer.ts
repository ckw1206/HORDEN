import { buildTree } from "./build-tree";

/** The Archer's tree (`21` §3.2–§3.4, `R-22.1`). */
export const archerTree = buildTree({
  classId: "archer",
  startName: "Archer's Mark",
  startNameZhHant: "弓手印記",
  branches: [
    {
      id: "quickdraw",
      theme: [
        { stat: "basicAttackSpeedPct" },
        { stat: "critChance" },
        { stat: "basicAttackDamagePct" },
      ],
      blooms: [
        {
          name: "Steady Draw",
          nameZhHant: "穩弦",
          entries: [
            { stat: "basicAttackSpeedPct", bp: 8 },
            { stat: "critChance", bp: 4 },
          ],
        },
        {
          name: "Nocking Rhythm",
          nameZhHant: "搭箭律動",
          entries: [
            { stat: "basicAttackSpeedPct", bp: 6 },
            { stat: "basicAttackDamagePct", bp: 6 },
          ],
        },
        {
          name: "Far Sight",
          nameZhHant: "遠望",
          entries: [
            { stat: "critChance", bp: 6 },
            { stat: "critMultiplier", bp: 6 },
          ],
        },
      ],
      heartwood: { id: "hair_trigger", name: "Hair Trigger", nameZhHant: "一觸即發" },
    },
    {
      id: "skysquall",
      theme: [
        { stat: "areaDamagePct" },
        { stat: "elementPct", element: "Fire" },
        { stat: "elementPct", element: "Water" },
        { stat: "elementPct", element: "Lightning" },
        { stat: "elementPct", element: "Earth" },
      ],
      blooms: [
        {
          name: "Volley Discipline",
          nameZhHant: "齊射紀律",
          entries: [
            { stat: "areaDamagePct", bp: 8 },
            { stat: "damagePct", bp: 4 },
          ],
        },
        {
          name: "Sky Rain",
          nameZhHant: "天降箭雨",
          entries: [
            { stat: "areaDamagePct", bp: 6 },
            { stat: "skillCooldownPct", bp: 6 },
          ],
        },
        {
          name: "Stormfletcher",
          nameZhHant: "風暴箭匠",
          entries: [
            { stat: "elementPct", element: "Lightning", bp: 6 },
            { stat: "elementPct", element: "Fire", bp: 3 },
            { stat: "elementPct", element: "Water", bp: 3 },
          ],
        },
      ],
      heartwood: { id: "splinterfletch", name: "Splinterfletch", nameZhHant: "裂羽" },
    },
    {
      id: "driftwind",
      theme: [
        { stat: "moveSpeedPct" },
        { stat: "evadeChance" },
        { stat: "maxHealthPct" },
        { stat: "dashRechargePct" },
      ],
      blooms: [
        {
          name: "Windborne",
          nameZhHant: "乘風",
          entries: [
            { stat: "moveSpeedPct", bp: 6 },
            { stat: "dashRechargePct", bp: 6 },
          ],
        },
        {
          name: "Second Wind",
          nameZhHant: "再起之息",
          entries: [
            { stat: "maxHealthPct", bp: 6 },
            { stat: "healthRegenPerSecond", bp: 6 },
          ],
        },
      ],
    },
  ],
});
