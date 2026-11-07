/**
 * The LOD triangle accounting (`13` §7.2, §7.5): with the near-enemy cap of each tier's plan,
 * the worst-case frame (every enemy slot the heaviest lane) fits the tier's triangle budget.
 *
 * Rules protected: `13` §7.2 `PERF_TRIANGLE_BUDGET_HIGH`, `_MED`, `_LOW`; `13` §7.5 (LOD
 * above 500 triangles, bias per tier).
 */
import { describe, expect, it } from "vitest";
import {
  ENEMY_INSTANCE_CAPACITY,
  PERF_TIERS,
  VISUALS,
  fixedTotal,
  laneTriangles,
  lodDistanceM,
  lodPlan,
  worstCaseTriangles,
  type PerfTierName,
} from "@/render/scene";
import { LOD_TRIANGLE_THRESHOLD } from "@/render/models";

const TIERS = Object.keys(PERF_TIERS) as PerfTierName[];

describe("lane LOD levels — 13 §7.5", () => {
  it("gives every lane over the threshold a coarse level of fewer triangles, and no other lane one", () => {
    const lanes = laneTriangles();
    for (const visual of VISUALS) {
      const { near, far } = lanes[visual.meshKind]!;
      expect(visual.hasLod, visual.id).toBe(visual.bodyTriangles > LOD_TRIANGLE_THRESHOLD);
      if (visual.hasLod) {
        expect(far, visual.id).toBeLessThan(visual.bodyTriangles / 2);
        expect(far, visual.id).toBeLessThan(near);
      } else {
        expect(far, visual.id).toBe(near);
      }
    }
  });

  it("makes every unit lane coarse: all enemies, bosses and the three familiars have a coarse level", () => {
    const withLod = VISUALS.filter((v) => v.hasLod).map((v) => v.id);
    for (const id of ["basic_crawler", "elite_alpha", "guardian_rootbeast", "emberling"]) {
      expect(withLod).toContain(id);
    }
    expect(VISUALS.filter((v) => v.cls === "enemy").every((v) => v.hasLod)).toBe(true);
  });
});

describe("worst-case frame triangles per tier — 13 §7.2", () => {
  it.each(TIERS)("fits the %s tier's triangle budget at the full enemy cap", (tier) => {
    const plan = lodPlan(tier);
    expect(plan.nearCap).toBeGreaterThan(0);
    expect(worstCaseTriangles(plan.nearCap)).toBeLessThanOrEqual(PERF_TIERS[tier].triangleBudget);
  });

  it("would not fit Low or Medium without the LOD split, so the cap is what holds the budget", () => {
    const uncapped = worstCaseTriangles(ENEMY_INSTANCE_CAPACITY);
    expect(uncapped).toBeGreaterThan(PERF_TIERS.low.triangleBudget);
    expect(lodPlan("low").nearCap).toBeLessThan(ENEMY_INSTANCE_CAPACITY);
    // One more full-model row than the plan allows breaks the Low budget.
    const low = lodPlan("low");
    expect(worstCaseTriangles(low.nearCap + 1)).toBeGreaterThan(PERF_TIERS.low.triangleBudget);
  });

  it("leaves High's whole crowd on the full model", () => {
    expect(lodPlan("high").nearCap).toBe(ENEMY_INSTANCE_CAPACITY);
  });

  it("switches sooner at a higher bias", () => {
    expect(lodPlan("low").distanceM).toBeLessThan(lodPlan("medium").distanceM);
    expect(lodPlan("medium").distanceM).toBeLessThan(lodPlan("high").distanceM);
    expect(lodPlan("medium").distanceM).toBeCloseTo(lodDistanceM(PERF_TIERS.medium.lodBias), 9);
  });

  it("counts the fixed load of projectiles, pickups, props and ground", () => {
    expect(fixedTotal()).toBeGreaterThan(100_000);
    expect(worstCaseTriangles(0)).toBeGreaterThan(fixedTotal());
  });
});
