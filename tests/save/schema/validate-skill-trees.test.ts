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

const ARCHER = "archer_quickdraw_b1";
const ARCHER_2 = "archer_quickdraw_b2";

/** The first `n` non-start nodes of `classId`'s tree in breadth-first order: a connected allocation. */
function connected(classId: string, n: number): string[] {
  const tree = treeByClass(classId)!;
  const seen = new Set<string>([tree.startNodeId]);
  const queue = [tree.startNodeId];
  const out: string[] = [];
  for (let head = 0; head < queue.length && out.length < n; head++) {
    for (const link of tree.nodes.find((node) => node.id === queue[head])!.links) {
      if (!seen.has(link) && out.length < n) {
        seen.add(link);
        queue.push(link);
        out.push(link);
      }
    }
  }
  return out;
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

describe("D10 skillTrees — a legal document is ok and unchanged (12 §16.1, R-22.2)", () => {
  it("the default trees and a populated legal tree validate ok, deep-equal to the input", () => {
    expect(validate(defaultProfile()).status).toBe("ok");
    const ids = [...connected("archer", 5)].sort();
    const raw = profileWith({ allocated: ids, essenceSpent: 230 });
    const out = validate(raw);
    expect(out.status).toBe("ok");
    expect(out.doc.skillTrees.byClass.archer).toEqual({ allocated: ids, essenceSpent: 230 });
    expect(out.doc.currency.essenceBalance).toBe(100);
  });

  it("a full tree (TREE_POINTS_MAX nodes, R-22.2) is legal", () => {
    const ids = connected("mage", TREE_POINTS_MAX).sort();
    const raw = profileWith({ allocated: [], essenceSpent: 0 });
    (raw["skillTrees"] as { byClass: Record<string, unknown> }).byClass["mage"] = {
      allocated: ids,
      essenceSpent: 3480,
    };
    expect(validate(raw).status).toBe("ok");
  });
});

describe("D10 skillTrees — an invalid allocation resets the class tree and refunds its whole essenceSpent (R-22.4, 12 §16.3)", () => {
  const cases: readonly [string, unknown][] = [
    ["an unknown node id (R-22.2)", [ARCHER, "archer_no_such_node"]],
    ["a node of another class's tree (R-22.2)", [ARCHER, "mage_start"]],
    ["the implicit start node stored (R-22.2)", ["archer_start", ARCHER]],
    ["a node not connected to the start through allocated nodes (R-22.2)", [ARCHER_2]],
    ["a duplicate id (R-22.2)", [ARCHER, ARCHER]],
    ["more than TREE_POINTS_MAX nodes (R-22.2)", connected("archer", TREE_POINTS_MAX + 1)],
    ["a non-string entry", [ARCHER, 7]],
    ["an allocated that is not a list", "archer_quickdraw_b1"],
    ["Essence spent on an empty tree (R-22.4 could never refund it)", []],
  ];

  for (const [name, allocated] of cases) {
    it(`${name}: the class resets, 60 Essence returns to the balance, and one repair is logged`, () => {
      const out = validate(profileWith({ allocated, essenceSpent: 60 }, 100));
      expect(out.status).toBe("repaired");
      expect(out.doc.skillTrees.byClass.archer).toEqual({ allocated: [], essenceSpent: 0 });
      expect(out.doc.currency.essenceBalance).toBe(160);
      expect(out.repairs.filter((r) => r.path === "skillTrees.byClass.archer")).toHaveLength(1);
    });
  }

  it("only the invalid class resets: a valid class beside it keeps its nodes and its spend, and its Essence is not refunded", () => {
    const raw = profileWith({ allocated: ["archer_no_such_node"], essenceSpent: 60 }, 100);
    const mageIds = connected("mage", 2).sort();
    (raw["skillTrees"] as { byClass: Record<string, unknown> }).byClass["mage"] = {
      allocated: mageIds,
      essenceSpent: 70,
    };
    const out = validate(raw);
    expect(out.doc.skillTrees.byClass.mage).toEqual({ allocated: mageIds, essenceSpent: 70 });
    expect(out.doc.currency.essenceBalance).toBe(160);
  });

  it("two invalid classes refund both spends", () => {
    const raw = profileWith({ allocated: ["x"], essenceSpent: 60 }, 0);
    (raw["skillTrees"] as { byClass: Record<string, unknown> }).byClass["warrior"] = {
      allocated: ["y"],
      essenceSpent: 30,
    };
    expect(validate(raw).doc.currency.essenceBalance).toBe(90);
  });

  it("an unrepairable essenceSpent on a reset class refunds nothing (clamped to 0 first)", () => {
    const out = validate(profileWith({ allocated: ["x"], essenceSpent: -50 }, 100));
    expect(out.doc.currency.essenceBalance).toBe(100);
    expect(out.doc.skillTrees.byClass.archer).toEqual({ allocated: [], essenceSpent: 0 });
  });
});

describe("D10 skillTrees — field repairs (12 §16.3, R-22.4)", () => {
  it("essenceSpent is clamped to an int >= 0: a negative, a fraction and a string each become 0 and log", () => {
    for (const bad of [-5, 1.5, "30", Number.NaN]) {
      const out = validate(profileWith({ allocated: [ARCHER], essenceSpent: bad }));
      expect(out.status).toBe("repaired");
      expect(out.doc.skillTrees.byClass.archer).toEqual({ allocated: [ARCHER], essenceSpent: 0 });
    }
  });

  it("allocated is sorted ascending on load, and the reorder is logged", () => {
    const sorted = connected("archer", 3).sort();
    const shuffled = [sorted[2]!, sorted[0]!, sorted[1]!];
    const out = validate(profileWith({ allocated: shuffled, essenceSpent: 120 }));
    expect(out.status).toBe("repaired");
    expect(out.doc.skillTrees.byClass.archer.allocated).toEqual(sorted);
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
    const raw = profileWith({ allocated: [ARCHER], essenceSpent: 30, future: 1 });
    (raw["skillTrees"] as { byClass: Record<string, unknown> }).byClass["druid"] = { x: 1 };
    const out = validate(raw);
    const byClass = out.doc.skillTrees.byClass as unknown as Record<string, unknown>;
    expect(byClass["archer"]).toEqual({ allocated: [ARCHER], essenceSpent: 30, future: 1 });
    expect(byClass["druid"]).toEqual({ x: 1 });
  });
});
