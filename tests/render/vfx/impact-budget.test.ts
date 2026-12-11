// R-25.4: the impacts one frame starts shrink as the crowd on screen grows; a critical or boss hit
// always plays; damage numbers and flashes are not budgeted.
import { describe, expect, it } from "vitest";
import {
  IMPACT_BUDGET_MAX,
  IMPACT_BUDGET_MIN,
  IMPACT_CROWD_FULL,
  IMPACT_CROWD_THIN,
  createImpactBudget,
  impactBudgetFor,
} from "@/render/effects";

describe("impactBudgetFor (R-25.4)", () => {
  it("is full for a thin crowd, minimal for a dense one, and falls monotonically between", () => {
    expect(impactBudgetFor(0)).toBe(IMPACT_BUDGET_MAX);
    expect(impactBudgetFor(IMPACT_CROWD_THIN)).toBe(IMPACT_BUDGET_MAX);
    expect(impactBudgetFor(IMPACT_CROWD_FULL)).toBe(IMPACT_BUDGET_MIN);
    expect(impactBudgetFor(10_000)).toBe(IMPACT_BUDGET_MIN);
    let prev = IMPACT_BUDGET_MAX;
    for (let n = 0; n <= IMPACT_CROWD_FULL + 20; n += 5) {
      const b = impactBudgetFor(n);
      expect(b).toBeLessThanOrEqual(prev);
      expect(b).toBeGreaterThanOrEqual(IMPACT_BUDGET_MIN);
      prev = b;
    }
  });
});

describe("createImpactBudget", () => {
  it("refuses plain impacts past the frame's budget and counts them", () => {
    const b = createImpactBudget();
    b.begin(IMPACT_CROWD_FULL);
    for (let i = 0; i < IMPACT_BUDGET_MIN; i += 1) expect(b.take(false)).toBe(true);
    expect(b.take(false)).toBe(false);
    expect(b.refused).toBe(1);
  });

  it("always passes a priority impact, and a new frame restores the budget", () => {
    const b = createImpactBudget();
    b.begin(IMPACT_CROWD_FULL);
    for (let i = 0; i < 50; i += 1) expect(b.take(true)).toBe(true);
    expect(b.take(false)).toBe(false);
    b.begin(0);
    expect(b.left).toBe(IMPACT_BUDGET_MAX);
    expect(b.take(false)).toBe(true);
  });
});
