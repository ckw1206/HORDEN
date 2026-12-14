/**
 * `content/upgrades/creature-traits` — the three always-on creature passives (D-668, `04` §5.3,
 * R-15.8): `ember_attunement`, `tide_attunement` and `root_attunement`. Each is an ordinary
 * `UpgradeDef` the run applies once at its start (`sim/progression/creature-trait`), so the
 * existing stat-modifier and granted-trigger paths do the work and no new effect kind exists.
 *
 * A trait is never offered at a level-up: its `classIds` is empty, so `R-21.12`'s class gate
 * refuses every class. It is not one of `R-10.15`'s five MVP passives.
 */

import type { UpgradeDef } from "./types";

const common = {
  category: "Passive",
  rarity: "Common",
  maxLevel: 1,
  compatibleTags: ["any"],
  // No class: `R-21.12` offers a class-gated upgrade only to the classes it names, so none is offered.
  classIds: [],
  synergyTags: [],
  prerequisites: [],
  excludes: [],
  uniquePerRun: true,
  fallback: false,
} as const;

/** The Mage hero's (Maren's) trait: every hit may set the target burning. */
export const emberAttunement: UpgradeDef = {
  ...common,
  id: "ember_attunement" as UpgradeDef["id"],
  name: "Ember Attunement",
  description: "Always on: each hit has a 5% chance to set the target burning.",
  nameZhHant: "餘燼親和",
  descriptionZhHant: "常駐：每次命中有 5% 機率使目標燃燒。",
  iconId: "ico_flame_core",
  effects: [
    {
      kind: "grantTrigger",
      on: "onHit",
      effect: { kind: "applyStatus", statusKind: "Burn", chance: 0.05 },
    },
  ],
};

/** The Archer hero's (Wren's) trait: every hit may slow the target, and a little health returns over time. */
export const tideAttunement: UpgradeDef = {
  ...common,
  id: "tide_attunement" as UpgradeDef["id"],
  name: "Tide Attunement",
  description:
    "Always on: each hit has a 10% chance to slow the target, and you regain 0.3 health per second.",
  nameZhHant: "潮汐親和",
  descriptionZhHant: "常駐：每次命中有 10% 機率使目標減速，且每秒恢復 0.3 點生命。",
  iconId: "ico_windstep",
  effects: [
    {
      kind: "grantTrigger",
      on: "onHit",
      effect: { kind: "applyStatus", statusKind: "Slow", chance: 0.1 },
    },
    { kind: "statModifier", stat: "healthRegenPerSecond", mode: "flat", value: 0.3 },
  ],
};

/** The Warrior hero's (Bram's) trait: rooted bulk, a little less damage taken and a little health back. */
export const rootAttunement: UpgradeDef = {
  ...common,
  id: "root_attunement" as UpgradeDef["id"],
  name: "Root Attunement",
  description: "Always on: take 3% less damage and regain 0.5 health per second.",
  nameZhHant: "根系親和",
  descriptionZhHant: "常駐：受到的傷害 -3%，每秒恢復 0.5 點生命。",
  iconId: "ico_broodroot",
  effects: [
    { kind: "statModifier", stat: "damageReduction", mode: "flat", value: 0.03 },
    { kind: "statModifier", stat: "healthRegenPerSecond", mode: "flat", value: 0.5 },
  ],
};
