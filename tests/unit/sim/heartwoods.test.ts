/**
 * Heartwood registry (`R-22.7`, `R-22.18`): every tree keystone names a registered
 * effect, and each effect's class owns the node's tree.
 */
import { describe, expect, it } from "vitest";
import { HEARTWOOD_IDS as CONTENT_IDS, SKILL_TREE_DEFS } from "@/content/skill-trees";
import {
  HEARTWOOD_EFFECTS,
  HEARTWOOD_HEX_DURATION_MULT,
  HEARTWOOD_IDS,
  heartwoodById,
} from "@/sim/heartwoods";

describe("heartwood registry", () => {
  it("covers exactly the keystones of the trees, in the owning class (R-22.7, R-22.18)", () => {
    const nodeIds: string[] = [];
    for (const tree of SKILL_TREE_DEFS) {
      for (const n of tree.nodes) {
        if (n.kind !== "keystone") continue;
        nodeIds.push(n.heartwoodId as string);
        expect(heartwoodById(n.heartwoodId as string)?.classId).toBe(tree.classId);
      }
    }
    expect([...nodeIds].sort()).toEqual([...HEARTWOOD_IDS].sort());
    expect(HEARTWOOD_EFFECTS).toHaveLength(9);
    expect([...CONTENT_IDS].sort()).toEqual([...HEARTWOOD_IDS].sort());
  });

  it("carries the R-22.7 numbers", () => {
    const get = (id: string) => heartwoodById(id)!;
    expect(get("hair_trigger").entries).toEqual([
      { stat: "basicAttackSpeedPct", value: 0.4 },
      { stat: "basicAttackDamagePct", value: -0.2 },
    ]);
    expect(get("splinterfletch").projectileCountAdd).toBe(2);
    expect(get("splinterfletch").entries).toEqual([
      { stat: "basicAttackDamagePct", value: -0.3 },
      { stat: "areaDamagePct", value: 0.25 },
    ]);
    expect(get("overcharge").entries).toEqual([
      { stat: "areaDamagePct", value: 0.3 },
      { stat: "skillCooldownPct", value: -0.15 },
    ]);
    expect(get("lingering_hex").statusDurationMult).toBe(HEARTWOOD_HEX_DURATION_MULT);
    expect(HEARTWOOD_HEX_DURATION_MULT).toBe(1.5);
    expect(get("lingering_hex").entries).toEqual([{ stat: "damagePct", value: -0.1 }]);
    expect(get("sapfury").entries).toEqual([
      { stat: "basicAttackSpeedPct", value: 0.25 },
      { stat: "damageReduction", value: -0.1 },
    ]);
    expect(get("bulwark_stance").entries).toEqual([
      { stat: "damageReduction", value: 0.1 },
      { stat: "maxHealthPct", value: 0.2 },
      { stat: "moveSpeedPct", value: -0.1 },
    ]);
    // R-22.18: the three keystones added by the redesign carry stat entries only.
    expect(get("thistledrift").entries).toEqual([
      { stat: "moveSpeedPct", value: 0.2 },
      { stat: "dashRechargePct", value: 0.25 },
      { stat: "maxHealthPct", value: -0.15 },
    ]);
    expect(get("aegis_mind").entries).toEqual([
      { stat: "damageReduction", value: 0.12 },
      { stat: "maxHealthPct", value: 0.15 },
      { stat: "damagePct", value: -0.12 },
    ]);
    expect(get("faultbreaker").entries).toEqual([
      { stat: "areaDamagePct", value: 0.3 },
      { stat: "elementPct", element: "Earth", value: 0.2 },
      { stat: "basicAttackDamagePct", value: -0.2 },
    ]);
    for (const id of ["thistledrift", "aegis_mind", "faultbreaker"]) {
      expect(get(id).projectileCountAdd).toBe(0);
      expect(get(id).statusDurationMult).toBe(1);
    }
    expect(heartwoodById("nope")).toBeUndefined();
  });
});
