/**
 * `broodroot` — the sustain/summon passive (`04` §7.6). The fifth MVP passive
 * (`R-10.15`). It attaches an on-damaged shield trigger, which `DamageSystem`
 * fires through `sim/progression/granted-triggers`; the shield drains over its
 * `durationS`. It carries the `summon` tag for offer weighting only: no summon is
 * spawned by this record.
 */

import type { UpgradeDef } from "./types";

export const broodroot: UpgradeDef = {
  id: "broodroot" as UpgradeDef["id"],
  name: "Broodroot",
  description:
    "Raises max health by 5%. Each time you take a hit, you gain a 4-point shield that fades over 3 seconds.",
  nameZhHant: "巢根",
  descriptionZhHant: "最大生命值 +5%。每次受到攻擊時，獲得 4 點護盾，並在 3 秒內逐漸消失。",
  iconId: "ico_broodroot",
  category: "Passive",
  rarity: "Epic",
  maxLevel: 8,
  compatibleTags: ["any"],
  synergyTags: ["summon", "sustain"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [
    { kind: "statModifier", stat: "maxHealthPct", mode: "pct", value: 0.05 },
    {
      kind: "grantTrigger",
      on: "onDamaged",
      effect: { kind: "grantShield", amount: 4, durationS: 3 },
    },
  ],
  fallback: false,
};
