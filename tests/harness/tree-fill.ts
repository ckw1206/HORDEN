/**
 * `R-22.22` — the lowest-cost legal order of `TREE_POINTS_MAX` points that a documented search
 * finds in a class tree. The search does not prove a minimum: its result is an upper bound on
 * the true minimum. It takes the cheapest of these candidates, every one replayed through
 * `checkAllocate`, so each price is the one the purchase path charges:
 *
 * 1. the witness orders below: legal 50-point fills that buy no rank 3 or rank 4, so the
 *    measure never exceeds them whatever `TREE_RANK_COST_MULT` holds;
 * 2. a beam search over purchase prefixes, merged by allocation (one prefix kept per allocation,
 *    the cheaper), ranked by cost so far plus a lower bound on the rest, once with every rank
 *    and once capped at rank 2. While the beam holds every allocation it is exhaustive;
 * 3. the reorder search on each candidate's final allocation and on the cheapest-next-point
 *    order's: the same points bought highest price multiplier first, as soon as the rules allow.
 *    R-22.14's price grows with the points held, so for one allocation an earlier slot belongs
 *    to the larger multiplier (rearrangement inequality) wherever the rules leave a choice.
 */

import {
  checkAllocate,
  nodeCost,
  TREE_POINTS_MAX,
  type SkillTreeDef,
  type TreeAllocation,
} from "@/content/skill-trees";

/** Prefixes the beam keeps per purchase step. */
export const TREE_FILL_BEAM_WIDTH = 400;

/**
 * Legal fills of `TREE_POINTS_MAX` points with no rank above 2, by class: node ids without the
 * class prefix, one entry per point bought, in purchase order.
 */
const WITNESS_ORDERS: Readonly<Record<string, readonly string[]>> = {
  archer: [
    "skysquall_t1 skysquall_t2 skysquall_sig skysquall_b1 skysquall_b2 skysquall_b2",
    "x_stormrunner driftwind_a2 driftwind_a2 skysquall_a1 skysquall_a2 skysquall_a2",
    "x_hail_of_needles quickdraw_b2 quickdraw_b1 quickdraw_sig quickdraw_a1 quickdraw_a2",
    "x_skirmishers_rhythm driftwind_b2 quickdraw_t1 quickdraw_t1 quickdraw_t2",
    "quickdraw_t2 quickdraw_a1 quickdraw_a3 quickdraw_a3 quickdraw_b1 quickdraw_b3",
    "quickdraw_b3 skysquall_t1 skysquall_t2 skysquall_a1 skysquall_a3 skysquall_a3",
    "skysquall_b1 skysquall_b3 skysquall_b3 driftwind_t1 driftwind_t1 driftwind_t2",
    "driftwind_t2 driftwind_a1 driftwind_a1 driftwind_a3 driftwind_a3 driftwind_b1",
    "driftwind_b1 driftwind_b3 driftwind_b3",
  ],
  mage: [
    "pyreheart_t1 pyreheart_t2 pyreheart_sig pyreheart_a1 pyreheart_a2 pyreheart_a2",
    "x_phoenix_hearth ward_b2 ward_b2 pyreheart_b1 pyreheart_b2 x_steam_veil",
    "rimeweaver_a2 rimeweaver_a2 rimeweaver_a1 rimeweaver_sig rimeweaver_b1 rimeweaver_b2",
    "x_frozen_ward ward_a2 pyreheart_t1 pyreheart_t2 pyreheart_a1 pyreheart_a3",
    "pyreheart_a3 pyreheart_b1 pyreheart_b3 pyreheart_b3 rimeweaver_t1 rimeweaver_t1",
    "rimeweaver_t2 rimeweaver_t2 rimeweaver_a1 rimeweaver_a3 rimeweaver_a3 rimeweaver_b1",
    "rimeweaver_b3 rimeweaver_b3 ward_t1 ward_t1 ward_t2 ward_t2 ward_a1 ward_a1 ward_a3",
    "ward_a3 ward_b1 ward_b1 ward_b3 ward_b3",
  ],
  warrior: [
    "mossguard_t1 mossguard_t2 mossguard_sig mossguard_b1 mossguard_b2 mossguard_b2",
    "x_rooted_fortress quakeroot_a2 quakeroot_a2 mossguard_a1 mossguard_a2 x_retaliation",
    "wildfury_b2 wildfury_b2 wildfury_b1 wildfury_sig wildfury_a1 wildfury_a2 wildfury_a2",
    "x_quakeswing wildfury_t1 wildfury_t1 wildfury_t2 wildfury_t2 wildfury_a1 wildfury_a3",
    "wildfury_a3 wildfury_b1 wildfury_b3 wildfury_b3 mossguard_t1 mossguard_t2",
    "mossguard_a1 mossguard_a3 mossguard_a3 mossguard_b1 mossguard_b3 mossguard_b3",
    "quakeroot_t1 quakeroot_b2 quakeroot_t1 quakeroot_t2 quakeroot_t2 quakeroot_a1",
    "quakeroot_a1 quakeroot_a3 quakeroot_a3 quakeroot_b1 quakeroot_b1 quakeroot_b3",
  ],
};

export interface TreeFill {
  /** Essence of the order. */
  readonly cost: number;
  /** Node ids, one per point bought, in purchase order. */
  readonly order: readonly string[];
}

/** The Essence of `order` from an empty tree, or `null` when a purchase is refused. */
export function replayFill(tree: SkillTreeDef, order: readonly string[]): number | null {
  const held: Record<string, number> = {};
  let total = 0;
  for (const id of order) {
    const check = checkAllocate(tree, held, id, Number.POSITIVE_INFINITY);
    if (!check.ok) return null;
    total += check.cost;
    held[id] = (held[id] ?? 0) + 1;
  }
  return total;
}

function witnessOrder(tree: SkillTreeDef): string[] {
  const ids = new Set(tree.nodes.map((n) => n.id));
  const chunks = WITNESS_ORDERS[tree.classId] ?? [];
  return chunks
    .join(" ")
    .split(" ")
    .filter((t) => t !== "")
    .map((t) => (ids.has(`${tree.classId}_${t}`) ? `${tree.classId}_${t}` : t));
}

/** The price multiplier of rank `rank` of `nodeId`, relative to a rank 1 passive. */
function multOf(tree: SkillTreeDef, nodeId: string, rank: number): number {
  const node = tree.nodes.find((n) => n.id === nodeId)!;
  return nodeCost(node.kind, 0, rank) / nodeCost("passive", 0, 1);
}

/** Each next point the cheapest one the rules allow, ties by record order. */
function cheapestNextOrder(tree: SkillTreeDef, points: number): string[] {
  const held: Record<string, number> = {};
  const order: string[] = [];
  for (let p = 0; p < points; p += 1) {
    let best: string | null = null;
    let bestCost = Number.POSITIVE_INFINITY;
    for (const node of tree.nodes) {
      const check = checkAllocate(tree, held, node.id, Number.POSITIVE_INFINITY);
      if (check.ok && check.cost < bestCost) {
        best = node.id;
        bestCost = check.cost;
      }
    }
    if (best === null) break;
    held[best] = (held[best] ?? 0) + 1;
    order.push(best);
  }
  return order;
}

/** The points of `order` bought again, highest multiplier first as soon as allowed, ties by record order. */
function reorderByMultiplier(tree: SkillTreeDef, order: readonly string[]): string[] {
  const target: Record<string, number> = {};
  for (const id of order) target[id] = (target[id] ?? 0) + 1;
  const held: Record<string, number> = {};
  const out: string[] = [];
  for (let p = 0; p < order.length; p += 1) {
    let best: string | null = null;
    let bestMult = Number.NEGATIVE_INFINITY;
    for (const node of tree.nodes) {
      const rank = held[node.id] ?? 0;
      if (rank >= (target[node.id] ?? 0)) continue;
      if (!checkAllocate(tree, held, node.id, Number.POSITIVE_INFINITY).ok) continue;
      const mult = multOf(tree, node.id, rank + 1);
      if (mult > bestMult) {
        best = node.id;
        bestMult = mult;
      }
    }
    if (best === null) return [...order];
    held[best] = (held[best] ?? 0) + 1;
    out.push(best);
  }
  return out;
}

interface Prefix {
  readonly held: TreeAllocation;
  readonly cost: number;
  readonly order: readonly string[];
  readonly score: number;
}

/**
 * The beam search. The bound prices every remaining point at a rank 1 passive's price and adds,
 * for each point the remaining multiplier-1 ranks cannot supply, the least extra multiplier at
 * the earliest remaining slot; no completion costs less.
 */
function beamOrder(tree: SkillTreeDef, points: number, rankCap: number, width: number): string[] {
  const unit = (n: number) => nodeCost("passive", n, 1);
  let fillerTotal = 0;
  let extraMin = Number.POSITIVE_INFINITY;
  for (const node of tree.nodes) {
    for (let r = 1; r <= Math.min(node.maxRank, rankCap); r += 1) {
      if (node.kind === "start") continue;
      const m = multOf(tree, node.id, r);
      if (m === 1) fillerTotal += 1;
      else extraMin = Math.min(extraMin, m - 1);
    }
  }
  const fillersHeld = (held: TreeAllocation) => {
    let sum = 0;
    for (const id of Object.keys(held)) {
      for (let r = 1; r <= (held[id] as number); r += 1) if (multOf(tree, id, r) === 1) sum += 1;
    }
    return sum;
  };
  const bound = (k: number, held: TreeAllocation) => {
    let s = 0;
    for (let n = k; n < points; n += 1) s += unit(n);
    const need = Math.max(0, points - k - (fillerTotal - fillersHeld(held)));
    for (let j = 0; j < need; j += 1) s += extraMin * unit(k + j);
    return s;
  };
  let layer: Prefix[] = [{ held: {}, cost: 0, order: [], score: 0 }];
  for (let k = 0; k < points; k += 1) {
    const next = new Map<string, Prefix>();
    for (const s of layer) {
      for (const node of tree.nodes) {
        const rank = s.held[node.id] ?? 0;
        if (rank + 1 > rankCap) continue;
        const check = checkAllocate(tree, s.held, node.id, Number.POSITIVE_INFINITY);
        if (!check.ok) continue;
        const held = { ...s.held, [node.id]: rank + 1 };
        const cost = s.cost + check.cost;
        const key = tree.nodes.map((n) => held[n.id] ?? 0).join(",");
        const old = next.get(key);
        if (old !== undefined && old.cost <= cost) continue;
        next.set(key, {
          held,
          cost,
          order: [...s.order, node.id],
          score: cost + bound(k + 1, held),
        });
      }
    }
    // Ties keep insertion order: `Array.prototype.sort` is stable.
    layer = [...next.values()].sort((a, b) => a.score - b.score).slice(0, width);
    if (layer.length === 0) return [];
  }
  return [...layer.sort((a, b) => a.cost - b.cost)[0]!.order];
}

/** `R-22.22` — the lowest-cost legal order of `points` points the search above finds in `tree`. */
export function lowestFoundFill(
  tree: SkillTreeDef,
  points: number = TREE_POINTS_MAX,
  width: number = TREE_FILL_BEAM_WIDTH,
): TreeFill {
  const greedy = cheapestNextOrder(tree, points);
  const seeds = [
    witnessOrder(tree),
    greedy,
    beamOrder(tree, points, Number.POSITIVE_INFINITY, width),
    beamOrder(tree, points, 2, width),
  ];
  let best: TreeFill | null = null;
  for (const order of [...seeds, ...seeds.map((o) => reorderByMultiplier(tree, o))]) {
    if (order.length !== points) continue;
    const cost = replayFill(tree, order);
    if (cost !== null && (best === null || cost < best.cost)) best = { cost, order };
  }
  if (best === null) throw new Error(`${tree.classId}: no legal order of ${points} points found`);
  return best;
}

/** The cheapest-next-point order's Essence, kept as the comparison the search must beat. */
export function cheapestNextFillCost(tree: SkillTreeDef, points: number = TREE_POINTS_MAX): number {
  return replayFill(tree, cheapestNextOrder(tree, points)) ?? Number.POSITIVE_INFINITY;
}

/** The witness order of `tree`'s class, as node ids. */
export function witnessFill(tree: SkillTreeDef): readonly string[] {
  return witnessOrder(tree);
}

/** The cheapest-next-point order bought again by the reorder pass, and its Essence. */
export function reorderedGreedyFillCost(
  tree: SkillTreeDef,
  points: number = TREE_POINTS_MAX,
): number {
  return (
    replayFill(tree, reorderByMultiplier(tree, cheapestNextOrder(tree, points))) ??
    Number.POSITIVE_INFINITY
  );
}
