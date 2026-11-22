/**
 * `R-22.23` — a save that holds ranks in the Archer's Tempest Quiver (A2) and Chain Fletching
 * (B2) loads unchanged: the node ids are kept, and their tunings now act on the arrow attribute
 * (A2 on whichever attribute is active, B2 on lightning) instead of the retired arrows.
 */
import { describe, expect, it } from "vitest";
import { arrowAttributeById } from "@/content/arrow-attributes";
import { checkAllocate, treeByClass, type TreeAllocation } from "@/content/skill-trees";
import { defaultProfile, defaultSkillTrees } from "@/services/save/defaults";
import type { ProfileDoc } from "@/services/save/types";
import { validateProfileDoc } from "@/services/save/validate";
import { arrowAttributeBounces, arrowAttributeTuning } from "@/sim/abilities";
import { foldTreeNodes } from "@/sim/build";

const A2 = "archer_skysquall_a2";
const B2 = "archer_skysquall_b2";

/** Buy `order` (node ids without the class prefix) one point at a time through `checkAllocate`. */
function buy(order: readonly string[]): { allocated: TreeAllocation; spent: number } {
  const tree = treeByClass("archer")!;
  const allocated: Record<string, number> = {};
  let spent = 0;
  for (const short of order) {
    const id = `archer_${short}`;
    const check = checkAllocate(tree, allocated, id, 1e9);
    if (!check.ok) throw new Error(`${id}: ${check.reason}`);
    allocated[id] = (allocated[id] ?? 0) + 1;
    spent += check.cost;
  }
  // A save writes the allocation's keys in ascending order (`12` §16.3).
  const sorted = Object.fromEntries(
    Object.keys(allocated)
      .sort()
      .map((id) => [id, allocated[id]!]),
  );
  return { allocated: sorted, spent };
}

describe("R-22.23 saved A2 and B2 ranks carry over to the attribute tunings", () => {
  const { allocated, spent } = buy([
    "skysquall_t1",
    "skysquall_t2",
    "skysquall_sig",
    "skysquall_b1",
    "skysquall_b2",
    "skysquall_b2",
    "skysquall_a1",
    "skysquall_a2",
    "skysquall_a2",
  ]);

  it("R-22.23: the profile validates ok and keeps both ranks", () => {
    const base = defaultProfile();
    const trees = defaultSkillTrees();
    const outcome = validateProfileDoc({
      ...base,
      skillTrees: {
        byClass: { ...trees.byClass, archer: { allocated, essenceSpent: spent } },
      },
    });
    expect(outcome.status === "repaired" ? outcome.repairs : []).toEqual([]);
    expect(outcome.status).toBe("ok");
    const doc = outcome.status === "reject" ? null : (outcome.value as ProfileDoc);
    const kept = doc?.skillTrees.byClass.archer?.allocated ?? {};
    expect(kept[A2]).toBe(2);
    expect(kept[B2]).toBe(2);
  });

  it("R-22.23: the ranks fold into attribute tunings that act on the active attribute", () => {
    const { tunings } = foldTreeNodes("archer", allocated, []);
    expect(tunings.filter((t) => t.attributeId !== undefined)).toEqual([
      { abilityId: "", attributeId: "active", field: "statusChanceAdd", value: 0.2 },
      { abilityId: "", attributeId: "lightning", field: "bounceCountAdd", value: 2 },
    ]);
    const fire = arrowAttributeById("fire")!;
    const lightning = arrowAttributeById("lightning")!;
    expect(arrowAttributeTuning(tunings, fire, "statusChanceAdd")).toBeCloseTo(0.2, 12);
    expect(arrowAttributeTuning(tunings, lightning, "statusChanceAdd")).toBeCloseTo(0.2, 12);
    expect(arrowAttributeBounces(tunings, lightning)).toBe(5);
    expect(arrowAttributeBounces(tunings, fire)).toBe(0);
  });
});
