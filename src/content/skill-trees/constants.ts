/**
 * `content/skill-trees/constants` — the constants of `01` §22 (R-22.20) that the tree records,
 * the validator and the allocation rules read. Each is declared once, here.
 */

/** `R-22.12` — passives per class tree (besides the start node). */
export const TREE_PASSIVE_NODES = 18;
/** `R-22.12` — skills per class tree. */
export const TREE_SKILL_NODES = 9;
/** `R-22.12` — keystones per class tree. */
export const TREE_KEYSTONE_NODES = 3;
/** `R-22.12` — crossings per class tree. */
export const TREE_CROSSING_NODES = 3;
/** `R-22.12` — the least shortest-path distance from the start node to a keystone, in links. */
export const TREE_KEYSTONE_MIN_DEPTH = 6;
/** `R-22.13` — the most points (ranks held) a class holds. */
export const TREE_POINTS_MAX = 50;
/** `R-22.13` — points a direction must hold before its keystone may be bought. */
export const TREE_KEYSTONE_GATE = 8;
/** `R-22.13` — the ranks of a passive. */
export const TREE_PASSIVE_MAX_RANK = 4;
/** `R-22.14` — the price base, Essence. */
export const TREE_COST_BASE = 30;
/** `R-22.14` — the price added per point already held, Essence. */
export const TREE_COST_STEP = 32;
/** `R-22.14` — the price multiplier of a passive. */
export const TREE_PASSIVE_MULT = 1;
/** `R-22.14` — the price multiplier of a skill. */
export const TREE_SKILL_MULT = 2;
/** `R-22.14` — the price multiplier of a crossing. */
export const TREE_CROSSING_MULT = 2;
/** `R-22.14` — the price multiplier of a keystone. */
export const TREE_KEYSTONE_MULT = 3;
/** `R-22.4` — the fraction of a class's spent Essence a respec returns. */
export const TREE_RESPEC_REFUND_PCT = 1.0;
/** `R-22.15` — a passive's budget per rank, in BP. */
export const TREE_PASSIVE_RANK_BP = 4;
/** `R-22.15` — a bundle's budget (a skill's or a crossing's), in BP. */
export const TREE_BUNDLE_BP = 12;
/** `R-22.15` — how far a node's summed BP may sit from its budget. */
export const TREE_BUDGET_TOLERANCE = 0.01;
/** `R-22.21` — points a node's direction must hold before that rank of the node may be bought, by rank. */
export const TREE_RANK_GATE: Readonly<Record<number, number>> = { 3: 8, 4: 14 };
/** `R-22.21` — the multiplier on `R-22.14`'s price of that rank of a node, by rank; a rank not listed is 1. */
export const TREE_RANK_COST_MULT: Readonly<Record<number, number>> = { 3: 1.5, 4: 2.0 };
/** `R-22.22` — the full clears whose Essence fills one class's tree to `TREE_POINTS_MAX`. */
export const TREE_RUNS_TO_CAP_TARGET = 28;
/** `R-22.22` — the least runs-to-cap in band. */
export const TREE_RUNS_TO_CAP_MIN = 20;
/** `R-22.22` — the most runs-to-cap in band. */
export const TREE_RUNS_TO_CAP_MAX = 34;
/** `R-22.17` — the most guaranteed signature upgrades in the first level-up offer. */
export const TREE_GUARANTEE_MAX = 2;

/** `R-22.7`, `R-22.18` — the heartwood effect ids a tree may name; the sim registry holds exactly these. */
export const HEARTWOOD_IDS: readonly string[] = [
  "hair_trigger",
  "splinterfletch",
  "overcharge",
  "lingering_hex",
  "sapfury",
  "bulwark_stance",
  "thistledrift",
  "aegis_mind",
  "faultbreaker",
];
