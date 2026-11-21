import { MAX_ENEMIES_ALIVE } from "@/content/balance";
/**
 * The LOD triangle accounting (`13` §7.2, §7.5): with the near-enemy cap of each tier's plan,
 * the worst-case frame (every enemy slot the heaviest lane) fits the tier's triangle budget.
 *
 * Rules protected: `13` §7.2 `PERF_TRIANGLE_BUDGET_HIGH`, `_MED`, `_LOW`; `13` §7.5 (LOD
 * above 500 triangles, bias per tier).
 */
import { describe, expect, it, vi } from "vitest";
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
import { LANE_MODELS, LOD_TRIANGLE_THRESHOLD, outlineWidthM } from "@/render/models";

// The module under test counts lanes through the models barrel; spying the geometry
// builder there proves the lane path never builds one.
vi.mock("@/render/models", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/render/models")>();
  return { ...actual, buildModelGeometry: vi.fn(actual.buildModelGeometry) };
});

describe("lane counts come from the registry, not from rebuilt geometry — 13 §7.5", () => {
  it("counts every lane with zero geometry builds", async () => {
    vi.resetModules();
    const models = await import("@/render/models");
    const lod = await import("@/render/scene/lod");
    vi.mocked(models.buildModelGeometry).mockClear();
    const lanes = lod.laneTriangles();
    expect(lanes).toHaveLength(VISUALS.length);
    expect(models.buildModelGeometry).not.toHaveBeenCalled();
  });

  it("keeps the exact per-lane table and the exact tier worst cases", () => {
    expect(laneTriangles().map((lane) => [lane.near, lane.far])).toEqual([
      [104, 104],
      [2998, 500],
      [3008, 499],
      [2368, 340],
      [4032, 544],
      [28, 28],
      [72, 72],
      [2996, 500],
      [2998, 499],
      [2998, 500],
      [3000, 500],
      [3000, 500],
      [2986, 499],
      [2424, 368],
      [4224, 592],
      [4000, 528],
      [96, 96],
      [68, 68],
      [116, 116],
      [72, 72],
      [116, 116],
      [8, 8],
      [16, 16],
      [32, 32],
      [64, 64],
      [128, 128],
      [68, 68],
      [64, 64],
    ]);
    expect(worstCaseTriangles(lodPlan("high").nearCap, "high")).toBe(1204000);
    expect(worstCaseTriangles(lodPlan("medium").nearCap, "medium")).toBe(798176);
    expect(worstCaseTriangles(lodPlan("low").nearCap, "low")).toBe(399624);
    // The imported prop sets add nothing to Low's fixed load: the decoration inside its render
    // distance fits under the code-built floor, so the cap is the one the enemy lanes alone give.
    expect(lodPlan("low").nearCap).toBe(6);
  });

  it("counts an outlined hull as a second copy of the body, and nothing where there is no hull", () => {
    const lanes = laneTriangles();
    let outlined = 0;
    for (const visual of VISUALS) {
      const { near } = lanes[visual.meshKind]!;
      if (outlineWidthM(visual.recipe.outline) > 0) {
        expect(near, visual.id).toBe(2 * visual.bodyTriangles);
        outlined += 1;
      } else {
        expect(near, visual.id).toBe(visual.bodyTriangles);
      }
    }
    expect(outlined).toBeGreaterThan(0);
  });
});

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

  it("gives every lane that draws an outline hull a coarse level, so no far count runs short (13 §7.2, §7.5)", () => {
    // A far row of a lane with no coarse level draws the same full model as its near
    // row, so a far count may equal the near count only where the lane draws no hull:
    // an outlined lane without a coarse level would have its far pool counted as body
    // alone while the pool draws body plus hull.
    const lanes = laneTriangles();
    let outlined = 0;
    for (const model of LANE_MODELS) {
      if (outlineWidthM(model.recipe.outline) > 0) {
        expect(model.hasLod, model.recipe.id).toBe(true);
        outlined += 1;
      } else {
        const { near, far } = lanes[model.meshKind]!;
        expect(far, model.recipe.id).toBe(near);
      }
    }
    expect(outlined).toBeGreaterThan(0);
  });

  it("makes every unit lane coarse: all enemies, bosses and the three familiars have a coarse level", () => {
    const withLod = VISUALS.filter((v) => v.hasLod).map((v) => v.id);
    for (const id of ["basic_crawler", "elite_alpha", "guardian_rootbeast", "emberling"]) {
      expect(withLod).toContain(id);
    }
    expect(VISUALS.filter((v) => v.cls === "enemy").every((v) => v.hasLod)).toBe(true);
  });

  it("keeps every boss lane within the heaviest basic-or-elite lane (09 §11.11 rule 8)", () => {
    const lanes = laneTriangles();
    let heaviest = 0;
    const bosses: number[] = [];
    for (let i = 0; i < VISUALS.length; i += 1) {
      const visual = VISUALS[i]!;
      if (visual.cls !== "enemy") continue;
      if (visual.boss) bosses.push(i);
      else heaviest = Math.max(heaviest, lanes[i]!.near);
    }
    expect(bosses.length).toBe(2);
    for (const i of bosses) expect(lanes[i]!.near, VISUALS[i]!.id).toBeLessThanOrEqual(heaviest);
  });
});

describe("worst-case frame triangles per tier — 13 §7.2", () => {
  it.each(TIERS)("fits the %s tier's triangle budget at the full enemy cap", (tier) => {
    const plan = lodPlan(tier);
    expect(plan.nearCap).toBeGreaterThan(0);
    expect(worstCaseTriangles(plan.nearCap, tier)).toBeLessThanOrEqual(
      PERF_TIERS[tier].triangleBudget,
    );
  });

  it("would not fit Low or Medium without the LOD split, so the cap is what holds the budget", () => {
    const uncapped = worstCaseTriangles(ENEMY_INSTANCE_CAPACITY, "low");
    expect(uncapped).toBeGreaterThan(PERF_TIERS.low.triangleBudget);
    expect(lodPlan("low").nearCap).toBeLessThan(ENEMY_INSTANCE_CAPACITY);
    // One more full-model row than the plan allows breaks the Low budget.
    const low = lodPlan("low");
    expect(worstCaseTriangles(low.nearCap + 1, "low")).toBeGreaterThan(
      PERF_TIERS.low.triangleBudget,
    );
  });

  it("leaves High's whole crowd on the full model", () => {
    // Every enemy the director can have alive (R-11.14) draws the full model; only the pool's
    // headroom above MAX_ENEMIES_ALIVE may draw the coarse one.
    expect(lodPlan("high").nearCap).toBeGreaterThanOrEqual(MAX_ENEMIES_ALIVE);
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
