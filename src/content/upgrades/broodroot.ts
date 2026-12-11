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
    "Per level: +5% max health. Whenever you take damage, you also gain a 4-point shield that fades over 3 s.",
  nameZhHant: "巢根",
  descriptionZhHant: "每級：生命值上限 +5%。每當你受到傷害，就獲得 4 點護盾，3 秒內逐漸消失。",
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
