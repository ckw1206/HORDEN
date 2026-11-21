/**
 * D10 validation and repair on load (`12-save.md` §16.3): a class tree with any invalid
 * allocation is reset as R-22.4 resets it and its whole `essenceSpent` joins D1's balance;
 * a legal tree is untouched; nothing is thrown.
 */
import { describe, expect, it } from "vitest";
import { TREE_POINTS_MAX, treeByClass } from "@/content/skill-trees";
import { defaultProfile, defaultSkillTrees } from "@/services/save/defaults";
import type { ProfileDoc } from "@/services/save/types";
import { validateProfileDoc } from "@/services/save/validate";

const ARCHER = "archer_quickdraw_t1";
const ARCHER_2 = "archer_quickdraw_t2";

/**
 * A legal allocation of `points` points of `classId`'s tree: nodes in breadth-first order from
 * the start (keystones skipped), each taken to rank 2 at most, then passives raised to their
 * maximum in the same order, so every held node is connected, no keystone gate is in play
 * (R-22.13) and every rank above 2 is backed by its direction's points (R-22.21).
 */
function connected(classId: string, points: number): Record<string, number> {
  const tree = treeByClass(classId)!;
  const seen = new Set<string>([tree.startNodeId]);
  const queue = [tree.startNodeId];
  const out: Record<string, number> = {};
  let held = 0;
  for (let head = 0; head < queue.length && held < points; head++) {
    for (const link of tree.nodes.find((node) => node.id === queue[head])!.links) {
      const node = tree.nodes.find((n) => n.id === link)!;
      if (seen.has(link) || node.kind === "keystone") continue;
      seen.add(link);
      queue.push(link);
      const rank = Math.min(node.maxRank, 2, points - held);
      if (rank > 0) {
        out[link] = rank;
        held += rank;
      }
    }
  }
  for (const id of queue) {
    const node = tree.nodes.find((n) => n.id === id)!;
    if (out[id] === undefined) continue;
    const rank = Math.min(node.maxRank, out[id] + points - held);
    held += rank - out[id];
    out[id] = rank;
  }
  return Object.fromEntries(
    Object.keys(out)
      .sort()
      .map((id) => [id, out[id]!]),
  );
}

function profileWith(archer: unknown, balance = 100): Record<string, unknown> {
  const base = defaultProfile();
  const trees = defaultSkillTrees();
  return {
    ...base,
    currency: { ...base.currency, essenceBalance: balance },
    skillTrees: { byClass: { ...trees.byClass, archer } },
  };
}

function validate(raw: unknown) {
  const outcome = validateProfileDoc(raw);
  if (outcome.status === "reject") throw new Error(outcome.reason);
  return {
    doc: outcome.value as ProfileDoc,
    repairs: outcome.status === "repaired" ? outcome.repairs : [],
    status: outcome.status,
  };
}

describe("D10 skillTrees — a legal document is ok and unchanged (12 §16.1, R-22.13)", () => {
  it("the default trees and a populated legal tree validate ok, deep-equal to the input", () => {
    expect(validate(defaultProfile()).status).toBe("ok");
    const held = connected("archer", 5);
    const raw = profileWith({ allocated: held, essenceSpent: 230 });
    const out = validate(raw);
    expect(out.status).toBe("ok");
    expect(out.doc.skillTrees.byClass.archer).toEqual({ allocated: held, essenceSpent: 230 });
    expect(out.doc.currency.essenceBalance).toBe(100);
  });

  it("a full tree (TREE_POINTS_MAX points, R-22.13) is legal", () => {
    const held = connected("mage", TREE_POINTS_MAX);
    expect(Object.values(held).reduce((a, b) => a + b, 0)).toBe(TREE_POINTS_MAX);
    const raw = profileWith({ allocated: {}, essenceSpent: 0 });
    (raw["skillTrees"] as { byClass: Record<string, unknown> }).byClass["mage"] = {
      allocated: held,
      essenceSpent: 5000,
    };
    expect(validate(raw).status).toBe("ok");
  });
});

describe("D10 skillTrees — an invalid allocation resets the class tree and refunds its whole essenceSpent (R-22.4, 12 §16.3)", () => {
  const cases: readonly [string, unknown][] = [
    ["an unknown node id (R-22.13)", { [ARCHER]: 1, archer_no_such_node: 1 }],
    ["a node of another class's tree (R-22.13)", { [ARCHER]: 1, mage_start: 1 }],
    ["the implicit start node stored (R-22.13)", { archer_start: 1, [ARCHER]: 1 }],
    ["a node not connected to the start through held nodes (R-22.13)", { [ARCHER_2]: 1 }],
    ["a rank of 0", { [ARCHER]: 0 }],
    ["a rank above the node's maximum", { [ARCHER]: 5 }],
    [
      "a rank 3 held without TREE_RANK_GATE points in its direction (R-22.21)",
      { ...connected("archer", 3), [ARCHER]: 3 },
    ],
    ["a fractional rank", { [ARCHER]: 1.5 }],
    ["a non-numeric rank", { [ARCHER]: "1" }],
    ["more than TREE_POINTS_MAX points (R-22.13)", connected("archer", TREE_POINTS_MAX + 1)],
    [
      "a keystone held without TREE_KEYSTONE_GATE points in its direction (R-22.13)",
      { ...connected("archer", 3), hair_trigger: 1 },
    ],
    ["a 1.3-shape list of node ids", [ARCHER]],
    ["an allocated that is not a map", "archer_quickdraw_t1"],
    ["Essence spent on an empty tree (R-22.4 could never refund it)", {}],
  ];

  for (const [name, allocated] of cases) {
    it(`${name}: the class resets, 60 Essence returns to the balance, and one repair is logged`, () => {
      const out = validate(profileWith({ allocated, essenceSpent: 60 }, 100));
      expect(out.status).toBe("repaired");
      expect(out.doc.skillTrees.byClass.archer).toEqual({ allocated: {}, essenceSpent: 0 });
      expect(out.doc.currency.essenceBalance).toBe(160);
      expect(out.repairs.filter((r) => r.path === "skillTrees.byClass.archer")).toHaveLength(1);
    });
  }

  for (const [name, allocated] of [
    ["a rank above the node's maximum", { [ARCHER]: 5 }],
    ["more than TREE_POINTS_MAX points", connected("archer", TREE_POINTS_MAX + 1)],
  ] as const) {
    it(`${name}: the repair's rule names 12-save.md §16.3 and R-22.13`, () => {
      const out = validate(profileWith({ allocated, essenceSpent: 60 }, 100));
      const repair = out.repairs.find((r) => r.path === "skillTrees.byClass.archer");
      expect(repair?.rule).toContain("12-save.md §16.3");
      expect(repair?.rule).toMatch(/\bR-22\.13\b/);
    });
  }

  it("only the invalid class resets: a valid class beside it keeps its ranks and its spend, and its Essence is not refunded", () => {
    const raw = profileWith({ allocated: { archer_no_such_node: 1 }, essenceSpent: 60 }, 100);
    const mageHeld = connected("mage", 2);
    (raw["skillTrees"] as { byClass: Record<string, unknown> }).byClass["mage"] = {
      allocated: mageHeld,
      essenceSpent: 70,
    };
    const out = validate(raw);
    expect(out.doc.skillTrees.byClass.mage).toEqual({ allocated: mageHeld, essenceSpent: 70 });
    expect(out.doc.currency.essenceBalance).toBe(160);
  });

  it("two invalid classes refund both spends", () => {
    const raw = profileWith({ allocated: { x: 1 }, essenceSpent: 60 }, 0);
    (raw["skillTrees"] as { byClass: Record<string, unknown> }).byClass["warrior"] = {
      allocated: { y: 1 },
      essenceSpent: 30,
    };
    expect(validate(raw).doc.currency.essenceBalance).toBe(90);
  });

  it("an unrepairable essenceSpent on a reset class refunds nothing (clamped to 0 first)", () => {
    const out = validate(profileWith({ allocated: { x: 1 }, essenceSpent: -50 }, 100));
    expect(out.doc.currency.essenceBalance).toBe(100);
    expect(out.doc.skillTrees.byClass.archer).toEqual({ allocated: {}, essenceSpent: 0 });
  });
});

describe("D10 skillTrees — field repairs (12 §16.3, R-22.4)", () => {
  it("essenceSpent is clamped to an int >= 0: a negative, a fraction and a string each become 0 and log", () => {
    for (const bad of [-5, 1.5, "30", Number.NaN]) {
      const out = validate(profileWith({ allocated: { [ARCHER]: 1 }, essenceSpent: bad }));
      expect(out.status).toBe("repaired");
      expect(out.doc.skillTrees.byClass.archer).toEqual({
        allocated: { [ARCHER]: 1 },
        essenceSpent: 0,
      });
    }
  });

  it("allocated's keys are sorted ascending on load, and the reorder is logged", () => {
    const held = connected("archer", 5);
    const sorted = Object.keys(held).sort();
    const shuffled: Record<string, number> = {};
    for (const id of [sorted[2]!, sorted[0]!, sorted[1]!]) shuffled[id] = held[id]!;
    const out = validate(profileWith({ allocated: shuffled, essenceSpent: 120 }));
    expect(out.status).toBe("repaired");
    expect(Object.keys(out.doc.skillTrees.byClass.archer.allocated)).toEqual(sorted);
    expect(out.doc.skillTrees.byClass.archer.essenceSpent).toBe(120);
    expect(out.doc.currency.essenceBalance).toBe(100);
  });

  it("a missing, garbled or partial skillTrees falls back to the default, and never throws", () => {
    for (const bad of [undefined, null, 7, "x", [], { byClass: 3 }, { byClass: [] }]) {
      const raw = { ...defaultProfile(), skillTrees: bad } as unknown;
      if (bad === undefined) delete (raw as Record<string, unknown>)["skillTrees"];
      const out = validate(raw);
      expect(out.status).toBe("repaired");
      expect(out.doc.skillTrees).toEqual(defaultSkillTrees());
    }
    const partial = validate({ ...defaultProfile(), skillTrees: { byClass: { archer: 5 } } });
    expect(partial.doc.skillTrees).toEqual(defaultSkillTrees());
  });

  it("an unknown key inside a class entry and an unknown class survive verbatim", () => {
    const raw = profileWith({ allocated: { [ARCHER]: 1 }, essenceSpent: 30, future: 1 });
    (raw["skillTrees"] as { byClass: Record<string, unknown> }).byClass["druid"] = { x: 1 };
    const out = validate(raw);
    const byClass = out.doc.skillTrees.byClass as unknown as Record<string, unknown>;
    expect(byClass["archer"]).toEqual({ allocated: { [ARCHER]: 1 }, essenceSpent: 30, future: 1 });
    expect(byClass["druid"]).toEqual({ x: 1 });
  });
});
