/**
 * `broodroot` — the summoner passive (`04` §7.6). The fifth MVP passive
 * (`R-10.15`). It attaches an on-damaged trigger and carries the `summon` tag;
 * the periodic-summon behaviour itself arrives with the summon path (`R-5.16`)
 * and is expressed here as data, not code.
 */

import type { UpgradeDef } from "./types";

export const broodroot: UpgradeDef = {
  id: "broodroot" as UpgradeDef["id"],
  name: "Broodroot",
  description: "Rooted growth answers harm with a summoned guardian.",
  iconId: "ico_broodroot",
  category: "Passive",
  rarity: "Epic",
  maxLevel: 8,
  compatibleTags: ["element:earth", "any"],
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
