import { buildTree } from "./build-tree";

/** The Mage's tree (`21` §3.2–§3.4, `R-22.1`). */
export const mageTree = buildTree({
  classId: "mage",
  startName: "Mage's Mark",
  startNameZhHant: "法師印記",
  branches: [
    {
      id: "pyreheart",
      theme: [
        { stat: "areaDamagePct" },
        { stat: "elementPct", element: "Fire" },
        { stat: "skillCooldownPct" },
      ],
      blooms: [
        {
          name: "Kindled Mind",
          nameZhHant: "燃念",
          entries: [
            { stat: "areaDamagePct", bp: 8 },
            { stat: "skillCooldownPct", bp: 4 },
          ],
        },
        {
          name: "Wildfire Sigil",
          nameZhHant: "野火印記",
          entries: [
            { stat: "elementPct", element: "Fire", bp: 8 },
            { stat: "areaDamagePct", bp: 4 },
          ],
        },
        {
          name: "Searing Halo",
          nameZhHant: "灼光環",
          entries: [
            { stat: "areaDamagePct", bp: 6 },
            { stat: "damagePct", bp: 6 },
          ],
        },
      ],
      heartwood: { id: "overcharge", name: "Overcharge", nameZhHant: "超載" },
    },
    {
      id: "rimeweaver",
      theme: [
        { stat: "elementPct", element: "Water" },
        { stat: "elementPct", element: "Earth" },
        { stat: "skillCooldownPct" },
      ],
      blooms: [
        {
          name: "Deep Chill",
          nameZhHant: "深寒",
          entries: [
            { stat: "elementPct", element: "Water", bp: 8 },
            { stat: "skillCooldownPct", bp: 4 },
          ],
        },
        {
          name: "Creeping Rot",
          nameZhHant: "蔓生腐蝕",
          entries: [
            { stat: "elementPct", element: "Earth", bp: 8 },
            { stat: "damagePct", bp: 4 },
          ],
        },
        {
          name: "Still Waters",
          nameZhHant: "靜水",
          entries: [
            { stat: "skillCooldownPct", bp: 8 },
            { stat: "maxHealthPct", bp: 4 },
          ],
        },
      ],
      heartwood: { id: "lingering_hex", name: "Lingering Hex", nameZhHant: "纏咒" },
    },
    {
      id: "ward",
      theme: [
        { stat: "maxHealthPct" },
        { stat: "damageReduction" },
        { stat: "healthRegenPerSecond" },
      ],
      blooms: [
        {
          name: "Inner Hearth",
          nameZhHant: "內爐",
          entries: [
            { stat: "maxHealthPct", bp: 6 },
            { stat: "healthRegenPerSecond", bp: 6 },
          ],
        },
        {
          name: "Mirror Skin",
          nameZhHant: "鏡膚",
          entries: [
            { stat: "damageReduction", bp: 8 },
            { stat: "evadeChance", bp: 4 },
          ],
        },
      ],
    },
  ],
});
