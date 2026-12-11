/**
 * `flame_core` — the Fire/DoT passive (`04` §7.6). One of the five MVP
 * passives (`R-10.15`). It grants a `+8%` Fire element pool contribution and an
 * on-hit Burn trigger; both are effect records, not code (`R-10.14`).
 */

import type { UpgradeDef } from "./types";

export const flameCore: UpgradeDef = {
  id: "flame_core" as UpgradeDef["id"],
  name: "Flame Core",
  description:
    "Per level: +8% Fire damage, and each of your hits has a 20% chance to set the foe alight.",
  nameZhHant: "火焰核心",
  descriptionZhHant: "每級：火焰傷害 +8%，你的每次攻擊有 20% 機率點燃敵人。",
  iconId: "ico_flame_core",
  category: "Passive",
  rarity: "Epic",
  maxLevel: 8,
  compatibleTags: ["any"],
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
