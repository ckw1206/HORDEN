/**
 * `flame_core` — the Fire/DoT passive (`04` §7.6). One of the five MVP
 * passives (`R-10.15`). It grants a `+8%` Fire element pool contribution and an
 * on-hit Burn trigger; both are effect records, not code (`R-10.14`).
 */

import type { UpgradeDef } from "./types";

export const flameCore: UpgradeDef = {
  id: "flame_core" as UpgradeDef["id"],
  name: "Flame Core",
  description: "Your hits set foes alight; +8% Fire damage.",
  iconId: "ico_flame_core",
  category: "Passive",
  rarity: "Epic",
  maxLevel: 8,
  compatibleTags: ["element:fire", "any"],
  synergyTags: ["element:fire", "dot"],
  prerequisites: [],
  excludes: [],
  uniquePerRun: false,
  effects: [
    { kind: "statModifier", stat: "elementPct", mode: "pct", value: 0.08 },
    {
      kind: "grantTrigger",
      on: "onHit",
      effect: { kind: "applyStatus", statusKind: "Burn", chance: 0.2 },
    },
  ],
  fallback: false,
};
