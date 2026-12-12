/**
 * `render/effects/impact-budget` — how many per-target impact effects start in one frame
 * (`22` §2, R-25.4). L4, headless: no three.js, so the budget is unit-testable.
 *
 * A wide area hit by one skill, or several skills landing together, would start an impact on every
 * body in a crowd and bury the battlefield under overlapping flashes. The budget shrinks as the
 * crowd on screen grows: a thin crowd gets every impact, a dense one gets a few per frame. Damage
 * numbers, the target's flash and a critical burst are not budgeted, so every hit still reads and
 * only the repeated impact sprites thin out. The rest of the hits' impacts are counted, not queued.
 */

/** Impacts one frame may start with a thin crowd. */
export const IMPACT_BUDGET_MAX = 16;
/** Impacts one frame may start with a crowd at or past {@link IMPACT_CROWD_FULL}. */
export const IMPACT_BUDGET_MIN = 4;
/** Enemies drawn at or under which the budget is at its maximum. */
export const IMPACT_CROWD_THIN = 40;
/** Enemies drawn at or over which the budget is at its minimum. */
export const IMPACT_CROWD_FULL = 240;

/** The impacts one frame may start for `enemiesDrawn` bodies on screen. */
export function impactBudgetFor(enemiesDrawn: number): number {
  if (enemiesDrawn <= IMPACT_CROWD_THIN) return IMPACT_BUDGET_MAX;
  if (enemiesDrawn >= IMPACT_CROWD_FULL) return IMPACT_BUDGET_MIN;
  const t = (enemiesDrawn - IMPACT_CROWD_THIN) / (IMPACT_CROWD_FULL - IMPACT_CROWD_THIN);
  return Math.round(IMPACT_BUDGET_MAX + (IMPACT_BUDGET_MIN - IMPACT_BUDGET_MAX) * t);
}

export interface ImpactBudget {
  /** Impacts the current frame has left. */
  readonly left: number;
  /** Impacts refused since construction. */
  readonly refused: number;
  /** Start a frame for a crowd of `enemiesDrawn`. */
  begin(enemiesDrawn: number): void;
  /** Spend one impact; `false` when the frame's budget is gone. `priority` always spends and passes. */
  take(priority: boolean): boolean;
}

export function createImpactBudget(): ImpactBudget {
  let left = IMPACT_BUDGET_MAX;
  let refused = 0;
  return {
    get left(): number {
      return left;
    },
    get refused(): number {
      return refused;
    },
    begin(enemiesDrawn: number): void {
      left = impactBudgetFor(enemiesDrawn);
    },
    take(priority: boolean): boolean {
      if (priority) {
        if (left > 0) left -= 1;
        return true;
      }
      if (left <= 0) {
        refused += 1;
        return false;
      }
      left -= 1;
      return true;
    },
  };
}
