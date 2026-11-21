/**
 * Skill trees (`21` §2–§5). Rules: R-22.12 (shape, symmetric links, connected, keystone depth),
 * R-22.13 (ranks, points, gate), R-22.14 (cost), R-22.4 (respec), R-22.15 (budgets),
 * R-22.16 (tunings), R-22.17 (signatures), R-22.18 (keystone ids), R-22.20 (constants),
 * R-22.21 (rank requirements), R-22.22 (pacing target constants).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS } from "@/content/abilities";
import { CLASS_DEFS } from "@/content/classes";
import { BP_WEIGHT } from "@/content/gear";
import {
  checkAllocate,
  directionPoints,
  distancesFrom,
  HEARTWOOD_IDS,
  nodeCost,
  pointsHeld,
  respecRefund,
  SKILL_TREE_DEFS,
  TREE_BUNDLE_BP,
  TREE_COST_BASE,
  TREE_COST_STEP,
  TREE_CROSSING_NODES,
  TREE_GUARANTEE_MAX,
  TREE_KEYSTONE_GATE,
  TREE_KEYSTONE_MIN_DEPTH,
  TREE_KEYSTONE_NODES,
  TREE_PASSIVE_MAX_RANK,
  TREE_PASSIVE_NODES,
  TREE_PASSIVE_RANK_BP,
  TREE_POINTS_MAX,
  TREE_RANK_COST_MULT,
  TREE_RANK_GATE,
  TREE_RESPEC_REFUND_PCT,
  TREE_RUNS_TO_CAP_MAX,
  TREE_RUNS_TO_CAP_MIN,
  TREE_RUNS_TO_CAP_TARGET,
  TREE_SKILL_NODES,
  treeByClass,
  TUNING_FIELD_DELIVERIES,
  validateSkillTrees,
  type SkillTreeDef,
  type TreeNode,
} from "@/content/skill-trees";
import { UPGRADE_DEFS } from "@/content/upgrades";

const ARCHER = treeByClass("archer") as SkillTreeDef;

function withNode(tree: SkillTreeDef, id: string, patch: Partial<TreeNode>): SkillTreeDef {
  return { ...tree, nodes: tree.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) };
}
const rules = (trees: readonly SkillTreeDef[]) =>
  validateSkillTrees(trees, HEARTWOOD_IDS).map((i) => `${i.ruleId}:${i.field}`);

describe("shipped trees", () => {
  it("pass the validator (R-22.12 to R-22.18)", () => {
    expect(validateSkillTrees(SKILL_TREE_DEFS, HEARTWOOD_IDS)).toEqual([]);
  });

  it("R-22.12: have 18 passives, 9 skills, 3 keystones and 3 crossings, and every ClassDef.treeId resolves", () => {
    for (const def of CLASS_DEFS) {
      const tree = SKILL_TREE_DEFS.find((t) => t.id === def.treeId);
      expect(tree?.classId).toBe(def.id);
      const kinds = (tree as SkillTreeDef).nodes.map((n) => n.kind);
      expect(kinds.filter((k) => k === "start")).toHaveLength(1);
      expect(kinds.filter((k) => k === "passive")).toHaveLength(TREE_PASSIVE_NODES);
      expect(kinds.filter((k) => k === "skill")).toHaveLength(TREE_SKILL_NODES);
      expect(kinds.filter((k) => k === "keystone")).toHaveLength(TREE_KEYSTONE_NODES);
      expect(kinds.filter((k) => k === "crossing")).toHaveLength(TREE_CROSSING_NODES);
      expect(tree?.directions).toHaveLength(3);
    }
  });

  it("R-22.12: shape each direction as a trunk, two branches and a keystone reached by either branch", () => {
    for (const tree of SKILL_TREE_DEFS) {
      const id = (dir: string, slot: string) => `${tree.classId}_${dir}_${slot}`;
      const byId = new Map(tree.nodes.map((n) => [n.id, n]));
      for (const dir of tree.directions) {
        const keystone = tree.nodes.find(
          (n) => n.direction === dir && n.kind === "keystone",
        ) as TreeNode;
        expect([...keystone.links].sort()).toEqual([id(dir, "a3"), id(dir, "b3")]);
        expect([...(byId.get(id(dir, "sig")) as TreeNode).links].sort()).toEqual(
          [id(dir, "a1"), id(dir, "b1"), id(dir, "t2")].sort(),
        );
        expect(tree.nodes.filter((n) => n.direction === dir)).toHaveLength(10);
      }
    }
  });

  it("R-22.12: join the facing branches with a crossing, the ring closing at the far end", () => {
    for (const tree of SKILL_TREE_DEFS) {
      const [d0, d1, d2] = tree.directions as [string, string, string];
      const id = (dir: string, slot: string) => `${tree.classId}_${dir}_${slot}`;
      const crossings = tree.nodes.filter((n) => n.kind === "crossing");
      expect(crossings.map((c) => [...c.links].sort())).toEqual([
        [id(d0, "b2"), id(d1, "a2")].sort(),
        [id(d1, "b2"), id(d2, "a2")].sort(),
        [id(d2, "b2"), id(d0, "a2")].sort(),
      ]);
    }
  });

  it("R-22.12: put each keystone at least TREE_KEYSTONE_MIN_DEPTH links from the start", () => {
    for (const tree of SKILL_TREE_DEFS) {
      const dist = distancesFrom(tree, tree.startNodeId);
      for (const n of tree.nodes) {
        if (n.kind === "keystone")
          expect(dist[n.id]).toBeGreaterThanOrEqual(TREE_KEYSTONE_MIN_DEPTH);
      }
    }
  });

  it("R-22.12: give every node of every tree its own id and its own name in both languages", () => {
    for (const tree of SKILL_TREE_DEFS) {
      expect(new Set(tree.nodes.map((n) => n.id)).size).toBe(tree.nodes.length);
      for (const n of tree.nodes) {
        expect(n.displayName.length, n.id).toBeGreaterThan(0);
        expect(n.nameZhHant?.length ?? 0, n.id).toBeGreaterThan(0);
      }
      // Within one tree the skills, crossings and keystones never share a name.
      const named = tree.nodes.filter((n) => n.kind !== "passive");
      expect(new Set(named.map((n) => n.displayName)).size).toBe(named.length);
    }
  });

  it("R-22.15: size each passive rank at TREE_PASSIVE_RANK_BP and each bundle at TREE_BUNDLE_BP", () => {
    for (const tree of SKILL_TREE_DEFS) {
      for (const n of tree.nodes) {
        if (n.entries === undefined) continue;
        const bp = n.entries.reduce((s, e) => s + e.value / BP_WEIGHT[e.stat], 0);
        expect(bp, n.id).toBeCloseTo(
          n.kind === "passive" ? TREE_PASSIVE_RANK_BP : TREE_BUNDLE_BP,
          6,
        );
      }
    }
  });

  it("R-22.13: give passives TREE_PASSIVE_MAX_RANK ranks and every skill one or two", () => {
    for (const tree of SKILL_TREE_DEFS) {
      for (const n of tree.nodes) {
        if (n.kind === "passive") expect(n.maxRank).toBe(TREE_PASSIVE_MAX_RANK);
        if (n.kind === "skill") expect([1, 2]).toContain(n.maxRank);
        if (n.kind === "keystone" || n.kind === "crossing") expect(n.maxRank).toBe(1);
      }
    }
  });

  it("R-22.7, R-22.18: name nine distinct keystones, three per class, each a registered heartwood", () => {
    const ids = SKILL_TREE_DEFS.flatMap((t) =>
      t.nodes.filter((n) => n.kind === "keystone").map((n) => n.heartwoodId),
    );
    expect(ids).toHaveLength(9);
    expect(new Set(ids).size).toBe(9);
    expect([...ids].sort()).toEqual([...HEARTWOOD_IDS].sort());
  });

  it("R-22.17: carry one signature skill per direction, each a NewAbility upgrade of the class pool", () => {
    for (const tree of SKILL_TREE_DEFS) {
      for (const dir of tree.directions) {
        const sigs = tree.nodes.filter(
          (n) => n.direction === dir && n.signatureUpgradeId !== undefined,
        );
        expect(sigs).toHaveLength(1);
        const upgrade = UPGRADE_DEFS.find((u) => u.id === sigs[0]?.signatureUpgradeId);
        expect(upgrade?.category).toBe("NewAbility");
        expect(upgrade?.classIds).toContain(tree.classId);
      }
      const ids = tree.nodes.map((n) => n.signatureUpgradeId).filter((s) => s !== undefined);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("R-22.16: tune only abilities of the class kit with a field their delivery honours", () => {
    const byId = new Map(ABILITY_DEFS.map((a) => [a.id as string, a]));
    for (const tree of SKILL_TREE_DEFS) {
      for (const n of tree.nodes) {
        for (const t of n.tunings ?? []) {
          for (const id of t.abilityIds) {
            const ability = byId.get(id);
            expect(ability, `${n.id} names ${id}`).toBeDefined();
            expect(TUNING_FIELD_DELIVERIES[t.field], `${n.id} ${t.field}`).toContain(
              ability?.deliveryKind,
            );
          }
        }
      }
    }
  });

  it("R-22.16's tuning anchor: a tuning is no larger than one ability-track step of its field (04 §15.3)", () => {
    const stepOf: Record<string, number> = {
      projectileCountAdd: 1,
      piercingAdd: 2,
      statusChanceAdd: 0.15,
      bounceCountAdd: 1,
      radiusAdd: 1,
      rangeAdd: 2,
      angleDegAdd: 20,
      knockbackAdd: 1,
      multiHitTicksAdd: 1,
      lineCountAdd: 2,
    };
    for (const tree of SKILL_TREE_DEFS) {
      for (const n of tree.nodes) {
        for (const t of n.tunings ?? []) {
          if (t.field === "cooldownMult") expect(t.value).toBeGreaterThanOrEqual(0.9);
          else expect(t.value, `${n.id} ${t.field}`).toBeLessThanOrEqual(stepOf[t.field] as number);
        }
      }
    }
  });
});

describe("R-20.12 a class with crit ceiling 0 holds no crit node", () => {
  it("R-20.12: no node of such a class's tree carries a crit stat or tuning; Pyre Focus keeps its id", () => {
    for (const cls of CLASS_DEFS) {
      if (cls.critChanceMax !== 0) continue;
      const tree = SKILL_TREE_DEFS.find((t) => t.classId === cls.id)!;
      for (const node of tree.nodes) {
        for (const entry of node.entries ?? []) {
          expect(entry.stat, node.id).not.toMatch(/crit/i);
        }
        for (const tuning of node.tunings ?? []) {
          expect(tuning.field, node.id).not.toMatch(/crit/i);
        }
      }
    }
    const mage = SKILL_TREE_DEFS.find((t) => t.classId === "mage")!;
    const pyreFocus = mage.nodes.find((n) => n.id === "mage_pyreheart_a3")!;
    expect(pyreFocus.displayName).toBe("Pyre Focus");
    expect(pyreFocus.entries).toEqual([
      { stat: "elementPct", element: "Fire", value: TREE_PASSIVE_RANK_BP * BP_WEIGHT.elementPct },
    ]);
  });
});

describe("the validator rejects (R-22.12 to R-22.17), naming the rule and the node", () => {
  it("a missing keystone, a broken link, a duplicate id and an unreachable node (R-22.12)", () => {
    const noKeystone = { ...ARCHER, nodes: ARCHER.nodes.filter((n) => n.id !== "hair_trigger") };
    expect(rules([noKeystone]).some((r) => r.startsWith("R-22.12:nodes"))).toBe(true);
    const broken = withNode(ARCHER, "archer_quickdraw_t2", {
      links: ["archer_quickdraw_t1", "ghost"],
    });
    expect(rules([broken])).toContain("R-22.12:nodes.archer_quickdraw_t2.links");
    const dup = { ...ARCHER, nodes: [...ARCHER.nodes, ARCHER.nodes[1] as TreeNode] };
    expect(rules([dup]).some((r) => r.startsWith("R-22.12:nodes."))).toBe(true);
    const island = withNode(ARCHER, "archer_quickdraw_sig", { links: [] });
    expect(rules([island]).some((r) => r.startsWith("R-22.12"))).toBe(true);
  });

  it("a passive off budget, a skill with both a bundle and tunings, a keystone with entries (R-22.15)", () => {
    const off = withNode(ARCHER, "archer_quickdraw_t1", {
      entries: [{ stat: "damagePct", value: 0.5 }],
    });
    expect(rules([off])).toContain("R-22.15:nodes.archer_quickdraw_t1.entries");
    const both = withNode(ARCHER, "archer_quickdraw_a2", {
      entries: [{ stat: "damagePct", value: 0.06 }],
    });
    expect(rules([both])).toContain("R-22.15:nodes.archer_quickdraw_a2.entries");
    const key = withNode(ARCHER, "hair_trigger", { entries: [{ stat: "damagePct", value: 0.04 }] });
    expect(rules([key])).toContain("R-22.15:nodes.hair_trigger.entries");
  });

  it("a tuning of an ability outside the kit, of a field the delivery ignores, or out of range (R-22.16)", () => {
    const foreign = withNode(ARCHER, "archer_quickdraw_a2", {
      tunings: [{ abilityIds: ["cleave"], field: "piercingAdd", value: 1 }],
    });
    expect(rules([foreign])).toContain("R-22.16:nodes.archer_quickdraw_a2.tunings");
    const wrongField = withNode(ARCHER, "archer_quickdraw_a2", {
      tunings: [{ abilityIds: ["swiftshot"], field: "angleDegAdd", value: 20 }],
    });
    expect(rules([wrongField])).toContain("R-22.16:nodes.archer_quickdraw_a2.tunings");
    const range = withNode(ARCHER, "archer_quickdraw_a2", {
      tunings: [{ abilityIds: ["swiftshot"], field: "cooldownMult", value: 1.4 }],
    });
    expect(rules([range])).toContain("R-22.16:nodes.archer_quickdraw_a2.tunings");
  });

  it("a signature that is not a pool upgrade of the class (R-22.17)", () => {
    const bad = withNode(ARCHER, "archer_quickdraw_sig", {
      signatureUpgradeId: "up_new_flame_nova",
    });
    expect(rules([bad])).toContain("R-22.17:nodes.archer_quickdraw_sig.signatureUpgradeId");
  });

  it("a keystone naming an unregistered heartwood (R-22.7)", () => {
    const bad = withNode(ARCHER, "hair_trigger", { heartwoodId: "ghost" });
    expect(rules([bad])).toContain("R-22.7:nodes.hair_trigger.heartwoodId");
  });
});

describe("the validator checks the structure the layout reads (R-22.12, R-22.15, R-22.17)", () => {
  const issues = (trees: readonly SkillTreeDef[]) =>
    validateSkillTrees(trees, HEARTWOOD_IDS).map((i) => `${i.ruleId}:${i.field}:${i.message}`);
  const has = (trees: readonly SkillTreeDef[], prefix: string, text: string): boolean =>
    issues(trees).some((i) => i.startsWith(prefix) && i.includes(text));
  /** Remove the link between `a` and `b` on both ends. */
  const unlink = (tree: SkillTreeDef, a: string, b: string): SkillTreeDef => ({
    ...tree,
    nodes: tree.nodes.map((n) =>
      n.id === a || n.id === b ? { ...n, links: n.links.filter((l) => l !== a && l !== b) } : n,
    ),
  });
  /** Add a link between `a` and `b` on both ends. */
  const relink = (tree: SkillTreeDef, a: string, b: string): SkillTreeDef => ({
    ...tree,
    nodes: tree.nodes.map((n) =>
      n.id === a
        ? { ...n, links: [...n.links, b] }
        : n.id === b
          ? { ...n, links: [...n.links, a] }
          : n,
    ),
  });
  const rename = (tree: SkillTreeDef, from: string, to: string): SkillTreeDef => ({
    ...tree,
    nodes: tree.nodes.map((n) => ({
      ...n,
      id: n.id === from ? to : n.id,
      links: n.links.map((l) => (l === from ? to : l)),
    })),
  });
  const [d0, d1, d2] = ARCHER.directions as [string, string, string];
  const id = (d: string, slot: string) => `archer_${d}_${slot}`;
  const crossing0 = ARCHER.nodes.filter((n) => n.kind === "crossing")[0] as TreeNode;
  const keystone0 = ARCHER.nodes.find((n) => n.kind === "keystone" && n.direction === d0)!;

  it("good content: every shipped tree has the shape", () => {
    for (const tree of SKILL_TREE_DEFS) expect(issues([tree])).toEqual([]);
  });

  it("R-22.12: a broken T1 to T2 to SIG chain", () => {
    expect(
      has(
        [unlink(ARCHER, id(d0, "t2"), id(d0, "sig"))],
        `R-22.12:directions.${d0}`,
        "T2 does not link to SIG",
      ),
    ).toBe(true);
  });

  it("R-22.12: a branch that does not leave SIG", () => {
    const moved = relink(unlink(ARCHER, id(d0, "sig"), id(d0, "b1")), id(d0, "t2"), id(d0, "b1"));
    expect(has([moved], `R-22.12:directions.${d0}`, "SIG does not link to B1")).toBe(true);
  });

  it("R-22.12: a keystone not linked to both A3 and B3", () => {
    const one = unlink(ARCHER, id(d0, "b3"), keystone0.id);
    expect(has([one], `R-22.12:directions.${d0}`, "B3 does not link to K")).toBe(true);
  });

  it("R-22.12: crossing i joined to anything but B2(i) and A2(i + 1)", () => {
    const wrong = relink(unlink(ARCHER, crossing0.id, id(d1, "a2")), crossing0.id, id(d2, "a2"));
    expect(
      has([wrong], `R-22.12:nodes.${crossing0.id}.links`, "crossing 0 must link exactly"),
    ).toBe(true);
  });

  it("R-22.15, R-22.13: a crossing with one stat twice, or with a direction", () => {
    const e = crossing0.entries![0]!;
    const oneStat = withNode(ARCHER, crossing0.id, { entries: [e, e] });
    expect(has([oneStat], `R-22.15:nodes.${crossing0.id}.entries`, "two stats")).toBe(true);
    const owned = withNode(ARCHER, crossing0.id, { direction: d0 });
    expect(has([owned], `R-22.13:nodes.${crossing0.id}.direction`, "no direction")).toBe(true);
  });

  it("R-22.17: a signature that is not on SIG", () => {
    const { signatureUpgradeId, ...bare } = ARCHER.nodes.find((n) => n.id === id(d0, "sig"))!;
    const moved = withNode(
      { ...ARCHER, nodes: ARCHER.nodes.map((n) => (n.id === bare.id ? bare : n)) },
      id(d0, "a2"),
      { signatureUpgradeId: signatureUpgradeId! },
    );
    expect(has([moved], `R-22.17:nodes.${id(d0, "a2")}.signatureUpgradeId`, "SIG node")).toBe(true);
    expect(has([moved], `R-22.17:directions.${d0}`, "carries no signature")).toBe(true);
  });

  it("R-22.15: a bundle skill with more than one rank", () => {
    const warrior = treeByClass("warrior") as SkillTreeDef;
    const bundle = warrior.nodes.find((n) => n.kind === "skill" && n.entries !== undefined)!;
    const two = withNode(warrior, bundle.id, { maxRank: 2 });
    expect(has([two], `R-22.15:nodes.${bundle.id}.maxRank`, "one rank")).toBe(true);
  });

  it("R-22.12: an id suffix the layout does not know, or a slot on the wrong branch", () => {
    const odd = rename(ARCHER, id(d0, "a3"), id(d0, "a4"));
    expect(has([odd], `R-22.12:nodes.${id(d0, "a4")}.id`, "slot one of")).toBe(true);
    expect(has([odd], `R-22.12:directions.${d0}`, "no a3 node")).toBe(true);
    const branch = withNode(ARCHER, id(d0, "t1"), { branch: "a" });
    expect(has([branch], `R-22.12:nodes.${id(d0, "t1")}.branch`, "branch trunk")).toBe(true);
  });
});

describe("R-22.14 cost and R-22.13 allocation", () => {
  it("R-22.14: prices a point TREE_KIND_MULT x (base + step x n)", () => {
    expect(nodeCost("passive", 0)).toBe(TREE_COST_BASE);
    expect(nodeCost("passive", 5)).toBe(TREE_COST_BASE + 5 * TREE_COST_STEP);
    expect([nodeCost("skill", 2), nodeCost("crossing", 2), nodeCost("keystone", 2)]).toEqual([
      100, 100, 150,
    ]);
    expect(nodeCost("start", 3)).toBe(0);
  });

  it("buys a first rank only next to the start or a held node, then ranks up to the maximum", () => {
    expect(checkAllocate(ARCHER, {}, "archer_quickdraw_t1", 1000)).toEqual({ ok: true, cost: 30 });
    expect(checkAllocate(ARCHER, {}, "archer_quickdraw_t2", 1000)).toEqual({
      ok: false,
      reason: "NOT_LINKED",
    });
    const held = { archer_quickdraw_t1: 1 };
    expect(checkAllocate(ARCHER, held, "archer_quickdraw_t1", 1000)).toEqual({
      ok: true,
      cost: 40,
    });
    expect(checkAllocate(ARCHER, held, "archer_quickdraw_t2", 1000)).toEqual({
      ok: true,
      cost: 40,
    });
    const maxed = {
      archer_quickdraw_t1: TREE_PASSIVE_MAX_RANK,
      archer_quickdraw_t2: 4,
      archer_quickdraw_sig: 1,
      archer_quickdraw_a1: 4,
      archer_quickdraw_b1: 4,
    };
    expect(checkAllocate(ARCHER, maxed, "archer_quickdraw_t1", 1e9)).toEqual({
      ok: false,
      reason: "MAX_RANK",
    });
  });

  it("R-22.21: prices rank 3 at 1.5x and rank 4 at 2x the R-22.14 price; ranks 1 and 2 keep it", () => {
    expect(nodeCost("passive", 8, 1)).toBe(110);
    expect(nodeCost("passive", 8, 2)).toBe(110);
    expect(nodeCost("passive", 8, 3)).toBe(165);
    expect(nodeCost("passive", 14, 4)).toBe(340);
    expect(nodeCost("passive", 29)).toBe(320);
  });

  it("R-22.21: the validator rejects a rank 3 or rank 4 price that is not positive and finite", () => {
    const costRules = (bad: number, atRank: number) =>
      validateSkillTrees([ARCHER], HEARTWOOD_IDS, (kind, held, rank = 1) =>
        rank === atRank ? bad : nodeCost(kind, held, rank),
      ).map((i) => `${i.ruleId}:${i.field}`);
    expect(costRules(1, 3)).toEqual([]);
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      for (const atRank of [3, 4]) {
        expect(costRules(bad, atRank), `rank ${atRank} at ${bad}`).toEqual([
          "R-22.21:cost.passive",
          "R-22.21:cost.skill",
          "R-22.21:cost.crossing",
          "R-22.21:cost.keystone",
        ]);
      }
    }
  });

  it("R-22.21: refuses rank 3 below 8 and rank 4 below 14 points in the direction, allows them at 8 and 14", () => {
    const seven = {
      archer_quickdraw_t1: 2,
      archer_quickdraw_t2: 2,
      archer_quickdraw_sig: 1,
      archer_quickdraw_a1: 2,
    };
    expect(directionPoints(ARCHER, seven, "quickdraw")).toBe(7);
    expect(checkAllocate(ARCHER, seven, "archer_quickdraw_t1", 1e9)).toEqual({
      ok: false,
      reason: "RANK_GATE",
    });
    const eight = { ...seven, archer_quickdraw_b1: 1 };
    expect(directionPoints(ARCHER, eight, "quickdraw")).toBe(8);
    expect(checkAllocate(ARCHER, eight, "archer_quickdraw_t1", 1e9)).toEqual({
      ok: true,
      cost: 165,
    });
    const thirteen = {
      ...eight,
      archer_quickdraw_t1: 3,
      archer_quickdraw_b1: 2,
      archer_quickdraw_a2: 1,
      archer_quickdraw_a3: 2,
    };
    expect(directionPoints(ARCHER, thirteen, "quickdraw")).toBe(13);
    expect(checkAllocate(ARCHER, thirteen, "archer_quickdraw_t1", 1e9)).toEqual({
      ok: false,
      reason: "RANK_GATE",
    });
    expect(checkAllocate(ARCHER, thirteen, "archer_quickdraw_a1", 1e9)).toEqual({
      ok: true,
      cost: 1.5 * (TREE_COST_BASE + 13 * TREE_COST_STEP),
    });
    const fourteen = { ...thirteen, archer_quickdraw_a1: 3 };
    expect(directionPoints(ARCHER, fourteen, "quickdraw")).toBe(14);
    expect(checkAllocate(ARCHER, fourteen, "archer_quickdraw_t1", 1e9)).toEqual({
      ok: true,
      cost: 340,
    });
    expect(checkAllocate(ARCHER, fourteen, "archer_quickdraw_t1", 339)).toEqual({
      ok: false,
      reason: "INSUFFICIENT_ESSENCE",
    });
  });

  it("gates a keystone on TREE_KEYSTONE_GATE points in its own direction, crossings counting for none", () => {
    const six = {
      archer_quickdraw_t1: 1,
      archer_quickdraw_t2: 1,
      archer_quickdraw_sig: 1,
      archer_quickdraw_a1: 1,
      archer_quickdraw_a2: 1,
      archer_quickdraw_a3: 1,
    };
    expect(directionPoints(ARCHER, six, "quickdraw")).toBe(6);
    expect(checkAllocate(ARCHER, six, "hair_trigger", 1000)).toEqual({
      ok: false,
      reason: "KEYSTONE_GATE",
    });
    const gated = { ...six, archer_quickdraw_t1: 2, archer_quickdraw_t2: 2 };
    expect(directionPoints(ARCHER, gated, "quickdraw")).toBe(TREE_KEYSTONE_GATE);
    expect(checkAllocate(ARCHER, gated, "hair_trigger", 1000).ok).toBe(true);
    const viaCrossing = { archer_quickdraw_t1: 1, archer_quickdraw_t2: 1, archer_quickdraw_sig: 1 };
    expect(
      directionPoints(ARCHER, { ...viaCrossing, archer_x_hail_of_needles: 1 }, "quickdraw"),
    ).toBe(3);
  });

  it("refuses at TREE_POINTS_MAX points and for an unknown node or the start node", () => {
    const full = {
      archer_quickdraw_t1: 4,
      archer_quickdraw_t2: 4,
      archer_skysquall_t1: 4,
      archer_skysquall_t2: 4,
      archer_driftwind_t1: 4,
      archer_driftwind_t2: 4,
      archer_quickdraw_sig: 1,
      archer_skysquall_sig: 1,
      archer_driftwind_sig: 1,
      archer_quickdraw_a1: 4,
      archer_quickdraw_b1: 4,
      archer_skysquall_a1: 4,
      archer_skysquall_b1: 4,
      archer_driftwind_a1: 4,
      archer_driftwind_b1: 3,
    };
    expect(pointsHeld(full)).toBe(50);
    expect(pointsHeld(full)).toBe(TREE_POINTS_MAX);
    expect(
      checkAllocate(ARCHER, { ...full, archer_driftwind_b1: 2 }, "archer_quickdraw_a2", 1e9),
    ).toEqual({ ok: true, cost: 2 * (TREE_COST_BASE + 49 * TREE_COST_STEP) });
    expect(checkAllocate(ARCHER, full, "archer_quickdraw_a2", 1e9)).toEqual({
      ok: false,
      reason: "POINTS_MAX",
    });
    for (const id of ["nope", "archer_start", "mage_start"]) {
      expect(checkAllocate(ARCHER, {}, id, 1000)).toEqual({ ok: false, reason: "UNKNOWN_NODE" });
    }
  });

  it("R-22.22: the band brackets the target, and every tree fills to TREE_POINTS_MAX by legal purchases", () => {
    expect(TREE_RUNS_TO_CAP_MIN).toBeLessThanOrEqual(TREE_RUNS_TO_CAP_TARGET);
    expect(TREE_RUNS_TO_CAP_TARGET).toBeLessThanOrEqual(TREE_RUNS_TO_CAP_MAX);
    for (const tree of SKILL_TREE_DEFS) {
      const held: Record<string, number> = {};
      for (let point = 0; point < TREE_POINTS_MAX; point++) {
        const id = tree.nodes.find((n) => checkAllocate(tree, held, n.id, 1e9).ok)?.id;
        expect(id, `${tree.classId} point ${point}`).toBeDefined();
        held[id as string] = (held[id as string] ?? 0) + 1;
      }
      expect(pointsHeld(held)).toBe(TREE_POINTS_MAX);
      expect(
        Object.values(held).some((rank) => rank > 2),
        tree.classId,
      ).toBe(true);
    }
  });

  it("R-22.4: refunds TREE_RESPEC_REFUND_PCT of the spent Essence, floored", () => {
    expect(respecRefund(870)).toBe(Math.floor(TREE_RESPEC_REFUND_PCT * 870));
    expect(respecRefund(7, 0.5)).toBe(3);
  });
});

describe("§22 constants tables and R-22.10 cite only live rules", () => {
  const rulebook = readFileSync("docs/design/01-core-rules.md", "utf8");
  const section22 = rulebook.slice(
    rulebook.indexOf("## 22."),
    rulebook.indexOf("## 23.", rulebook.indexOf("## 22.")),
  );

  it("R-22.20: every constant has exactly one live row across the §22 tables", () => {
    const live = new Map<string, number>();
    for (const line of section22.split("\n")) {
      const m = /^\| `([A-Z][A-Z0-9_]+)`/.exec(line);
      if (m === null || line.includes("| RETIRED |")) continue;
      live.set(m[1]!, (live.get(m[1]!) ?? 0) + 1);
    }
    expect(live.size).toBeGreaterThan(20);
    expect([...live].filter(([, n]) => n !== 1)).toEqual([]);
    expect(live.get("TREE_POINTS_MAX")).toBe(1);
  });

  it("R-22.10: cites none of the retired rules and none of the retired node terms", () => {
    const start = rulebook.indexOf("**R-22.10");
    const text = rulebook.slice(start, rulebook.indexOf("**R-22.11", start));
    expect(text.length).toBeGreaterThan(500);
    expect(text.match(/R-22\.(1|2|3|6)(?![0-9])/g)).toBeNull();
    expect(text.match(/\b(bud|bloom)s?\b/gi)).toBeNull();
    for (const id of ["R-22.12", "R-22.13", "R-22.14", "R-22.16", "R-22.17"])
      expect(text).toContain(id);
  });
});

describe("R-22.20 constants are the rulebook's table", () => {
  const rulebook = readFileSync("docs/design/01-core-rules.md", "utf8");
  const section = rulebook.slice(
    rulebook.indexOf("**R-22.20"),
    rulebook.indexOf("\n---", rulebook.indexOf("**R-22.20")),
  );
  const valueOf = (name: string): string => {
    const row = section.split("\n").find((l) => l.startsWith(`| \`${name}\``));
    if (row === undefined) throw new Error(`no row for ${name} in R-22.20`);
    return (row.split("|")[2] ?? "").trim();
  };

  it("R-22.20: pins every constant to its row", () => {
    const pins: readonly (readonly [string, number])[] = [
      ["TREE_PASSIVE_NODES", TREE_PASSIVE_NODES],
      ["TREE_SKILL_NODES", TREE_SKILL_NODES],
      ["TREE_KEYSTONE_NODES", TREE_KEYSTONE_NODES],
      ["TREE_CROSSING_NODES", TREE_CROSSING_NODES],
      ["TREE_KEYSTONE_MIN_DEPTH", TREE_KEYSTONE_MIN_DEPTH],
      ["TREE_POINTS_MAX", TREE_POINTS_MAX],
      ["TREE_KEYSTONE_GATE", TREE_KEYSTONE_GATE],
      ["TREE_PASSIVE_MAX_RANK", TREE_PASSIVE_MAX_RANK],
      ["TREE_COST_BASE", TREE_COST_BASE],
      ["TREE_COST_STEP", TREE_COST_STEP],
      ["TREE_RESPEC_REFUND_PCT", TREE_RESPEC_REFUND_PCT],
      ["TREE_PASSIVE_RANK_BP", TREE_PASSIVE_RANK_BP],
      ["TREE_BUNDLE_BP", TREE_BUNDLE_BP],
      ["TREE_GUARANTEE_MAX", TREE_GUARANTEE_MAX],
    ];
    for (const [name, value] of pins) expect(Number(valueOf(name)), name).toBe(value);
    expect(valueOf("TREE_KIND_MULT")).toBe("1 / 2 / 2 / 3");
    expect(valueOf("TREE_RANK_GATE")).toBe(`${TREE_RANK_GATE[3]} / ${TREE_RANK_GATE[4]}`);
    expect(valueOf("TREE_RANK_COST_MULT")).toBe(
      `${TREE_RANK_COST_MULT[3]} / ${TREE_RANK_COST_MULT[4]}`,
    );
    expect(Number(valueOf("TREE_RUNS_TO_CAP_TARGET"))).toBe(TREE_RUNS_TO_CAP_TARGET);
    expect(Number(valueOf("TREE_RUNS_TO_CAP_MIN"))).toBe(TREE_RUNS_TO_CAP_MIN);
    expect(Number(valueOf("TREE_RUNS_TO_CAP_MAX"))).toBe(TREE_RUNS_TO_CAP_MAX);
    expect([TREE_POINTS_MAX, TREE_PASSIVE_MAX_RANK, TREE_KEYSTONE_GATE]).toEqual([50, 4, 8]);
    expect([
      nodeCost("passive", 0),
      nodeCost("skill", 0),
      nodeCost("crossing", 0),
      nodeCost("keystone", 0),
    ]).toEqual([30, 60, 60, 90]);
  });
});
