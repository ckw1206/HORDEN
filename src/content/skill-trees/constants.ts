/**
 * `content/skill-trees/constants` — the constants of `01` §22 (R-22.9) that the tree records,
 * the validator and the allocation rules read, and the stat weights of R-22.5. Each is
 * declared once, here.
 */

import type { UpgradeStatKey } from "@/content/keys";

/** `R-22.1` — bud nodes per tree. */
export const TREE_BUD_NODES = 30;
/** `R-22.1` — blooms per tree. */
export const TREE_BLOOM_NODES = 8;
/** `R-22.1` — heartwoods per tree. */
export const TREE_HEARTWOOD_NODES = 2;
/** `R-22.1` — the least shortest-path distance from the start node to a heartwood, in links. */
export const TREE_HEARTWOOD_MIN_DEPTH = 6;
/** `R-22.2` — the most allocated nodes a class holds besides the start node. */
export const TREE_POINTS_MAX = 24;
/** `R-22.3` — the price base, Essence. */
export const TREE_COST_BASE = 30;
/** `R-22.3` — the price added per node already held, Essence. */
export const TREE_COST_STEP = 10;
/** `R-22.3` — the price multiplier of a bud node. */
export const TREE_BUD_MULT = 1;
/** `R-22.3` — the price multiplier of a bloom. */
export const TREE_BLOOM_MULT = 2;
/** `R-22.3` — the price multiplier of a heartwood. */
export const TREE_HEARTWOOD_MULT = 3;
/** `R-22.4` — the fraction of a class's spent Essence a respec returns. */
export const TREE_RESPEC_REFUND_PCT = 1.0;
/** `R-22.6` — a bud node's budget, in BP. */
export const TREE_BUD_BP = 4;
/** `R-22.6` — a bloom's budget, in BP. */
export const TREE_BLOOM_BP = 12;
/** `R-22.6` — how far a node's summed BP may sit from its budget. */
export const TREE_BUDGET_TOLERANCE = 0.01;

/** `R-22.5` — the value of one budget point for each stat key a node or item may carry. */
export const BP_WEIGHT: Readonly<Partial<Record<UpgradeStatKey, number>>> = {
  damagePct: 0.01,
  maxHealthPct: 0.015,
  maxHealthFlat: 2,
  moveSpeedPct: 0.005,
  critChance: 0.004,
  critMultiplier: 0.02,
  basicAttackDamagePct: 0.015,
  basicAttackSpeedPct: 0.0075,
  skillCooldownPct: 0.006,
  areaDamagePct: 0.012,
  elementPct: 0.015,
  damageReduction: 0.003,
  healthRegenPerSecond: 0.1,
  pickupRadiusPct: 0.02,
  evadeChance: 0.003,
  dashRechargePct: 0.008,
};

/** `R-22.7` — the heartwood effect ids a tree may name; the sim registry holds exactly these. */
export const HEARTWOOD_IDS: readonly string[] = [
  "hair_trigger",
  "splinterfletch",
  "overcharge",
  "lingering_hex",
  "sapfury",
  "bulwark_stance",
];
