import { describe, expect, it } from "vitest";
import {
  awardXp,
  createRunProgression,
  PLAYER_LEVEL_CAP,
  XP_ORB_VALUE_TO_ESSENCE,
  xpToNext,
} from "@/sim/progression";

/**
 * `R-9.6`/`R-9.7` — the award path into the XP total: the level cap, the tick's
 * summed award, and the carry-over overflow. `05` §2.5's `awardXp` is the rule.
 *
 * Every `it("…")` names its rule ID, whole-token (`15` §5 M3).
 */
describe("sim/progression awardXp", () => {
  it("R-9.7: overflow XP is never lost — one orb crossing several thresholds applies in full", () => {
    const run = createRunProgression();
    const first = xpToNext(1);
    const second = xpToNext(2);
    // An orb worth both thresholds plus 1 carries the excess into level 3.
    awardXp(run, first + second + 1);
    expect(run.level).toBe(3);
    expect(run.xpTotal).toBe(1);
    expect(run.pendingLevelCount).toBe(2);
  });

  it("R-9.7: the exact-threshold case awards a level and leaves zero banked", () => {
    const run = createRunProgression();
    awardXp(run, xpToNext(1));
    expect(run.level).toBe(2);
    expect(run.xpTotal).toBe(0);
    expect(run.pendingLevelCount).toBe(1);
  });

  it("R-9.7: one below the threshold does not cross it", () => {
    const run = createRunProgression();
    awardXp(run, xpToNext(1) - 1);
    expect(run.level).toBe(1);
    expect(run.xpTotal).toBe(xpToNext(1) - 1);
    expect(run.pendingLevelCount).toBe(0);
  });

  it("R-9.6: at the level cap, XP is still collected and awards Essence, with no level-up", () => {
    const run = createRunProgression();
    run.level = PLAYER_LEVEL_CAP;
    const amount = 50;
    awardXp(run, amount);
    expect(run.level).toBe(PLAYER_LEVEL_CAP);
    expect(run.pendingLevelCount).toBe(0);
    expect(run.essenceEarned).toBeCloseTo(amount * XP_ORB_VALUE_TO_ESSENCE);
  });
});
