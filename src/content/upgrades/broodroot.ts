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
  description: "Rooted growth answers harm with a brief barrier.",
  nameZhHant: "巢根",
  descriptionZhHant: "扎根的生長以短暫護盾回應傷害。",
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
