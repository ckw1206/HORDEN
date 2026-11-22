/**
 * `R-22.23` — the tree validator checks an attribute tuning: its target is an attribute of the
 * tree's class or `active`, its field is an attribute tuning field, and it names abilities or
 * attributes, not both. The shipped Archer tree passes.
 */
import { describe, expect, it } from "vitest";
import {
  HEARTWOOD_IDS,
  SKILL_TREE_DEFS,
  treeByClass,
  validateSkillTrees,
  type SkillTreeDef,
  type TreeTuning,
} from "@/content/skill-trees";

const A2 = "archer_skysquall_a2";

/** The shipped trees with the Archer's A2 tunings replaced by `tunings`. */
function withA2(tunings: readonly TreeTuning[], classId = "archer"): readonly SkillTreeDef[] {
  return SKILL_TREE_DEFS.map((tree) => {
    if (tree.classId !== classId) return tree;
    const nodeId = classId === "archer" ? A2 : tree.nodes.find((n) => n.tunings?.length)!.id;
    return {
      ...tree,
      nodes: tree.nodes.map((n) => (n.id === nodeId ? { ...n, tunings } : n)),
    };
  });
}

const issues = (trees: readonly SkillTreeDef[]) =>
  validateSkillTrees(trees, HEARTWOOD_IDS).filter((i) => i.ruleId === "R-22.23");

describe("R-22.23 attribute tunings in the tree validator", () => {
  it("R-22.23: the shipped trees pass, and the Archer's A2 and B2 tune attributes", () => {
    expect(validateSkillTrees(SKILL_TREE_DEFS, HEARTWOOD_IDS)).toEqual([]);
    const archer = treeByClass("archer")!;
    const node = (id: string) => archer.nodes.find((n) => n.id === id)!;
    expect(node(A2).tunings).toEqual([
      { abilityIds: [], attributeIds: ["active"], field: "statusChanceAdd", value: 0.1 },
    ]);
    expect(node("archer_skysquall_b2").tunings).toEqual([
      { abilityIds: [], attributeIds: ["lightning"], field: "bounceCountAdd", value: 1 },
    ]);
  });

  it("R-22.23: rejects an unknown attribute, accepts every real one and active", () => {
    const tune = (id: string): TreeTuning => ({
      abilityIds: [],
      attributeIds: [id],
      field: "statusChanceAdd",
      value: 0.1,
    });
    expect(issues(withA2([tune("acid")])).map((i) => i.message)).toEqual([
      "attribute acid is not an attribute of archer",
    ]);
    for (const id of ["active", "fire", "ice", "lightning", "poison"])
      expect(issues(withA2([tune(id)])), id).toEqual([]);
  });

  it("R-22.23: rejects a field an attribute does not honour", () => {
    const bad: TreeTuning = { abilityIds: [], attributeIds: ["fire"], field: "rangeAdd", value: 1 };
    expect(issues(withA2([bad])).map((i) => i.message)).toEqual([
      "rangeAdd is not an attribute tuning field",
    ]);
  });

  it("R-22.23: rejects an attribute tuning on a class with no attributes", () => {
    const tune: TreeTuning = {
      abilityIds: [],
      attributeIds: ["active"],
      field: "statusChanceAdd",
      value: 0.1,
    };
    expect(issues(withA2([tune], "mage")).map((i) => i.message)).toEqual([
      "mage has no attribute to be active",
    ]);
  });

  it("R-22.23: rejects a tuning that names abilities and attributes together", () => {
    const both: TreeTuning = {
      abilityIds: ["swiftshot"],
      attributeIds: ["fire"],
      field: "statusChanceAdd",
      value: 0.1,
    };
    expect(issues(withA2([both])).map((i) => i.message)).toEqual([
      "a tuning names abilities or attributes, not both",
    ]);
  });
});
