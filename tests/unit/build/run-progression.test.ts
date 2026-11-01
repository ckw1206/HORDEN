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

  // --- The cap boundary (task 52, R-9.6/R-9.7) -------------------------------
  // The property: at the cap, no XP is lost (R-9.7); any XP that reaches the cap
  // is collected as Essence (R-9.6). The enumeration that falsifies the old
  // shape is an award that raises the level *to* the cap and leaves an excess:
  // the old loop exited on `level < PLAYER_LEVEL_CAP` and banked the excess in
  // `xpTotal` forever. Cases 1–3 each assert the run is at the cap, so a test
  // that never reaches the boundary cannot pass them by accident.

  it("R-9.6/R-9.7: an award landing exactly on the cap converts nothing and banks nothing", () => {
    const run = createRunProgression();
    run.level = PLAYER_LEVEL_CAP - 1;
    // Exactly the threshold 49 -> 50: no overflow, nothing converted.
    awardXp(run, xpToNext(PLAYER_LEVEL_CAP - 1));
    expect(run.level).toBe(PLAYER_LEVEL_CAP); // reached the boundary
    expect(run.xpTotal).toBe(0);
    expect(run.pendingLevelCount).toBe(1);
    expect(run.essenceEarned).toBe(0);
  });

  it("R-9.6/R-9.7: an award crossing the cap converts the excess to Essence", () => {
    const run = createRunProgression();
    run.level = PLAYER_LEVEL_CAP - 1;
    const excess = 7;
    awardXp(run, xpToNext(PLAYER_LEVEL_CAP - 1) + excess);
    expect(run.level).toBe(PLAYER_LEVEL_CAP); // reached the boundary
    expect(run.xpTotal).toBe(0); // the excess is not banked (R-9.7)
    expect(run.pendingLevelCount).toBe(1);
    expect(run.essenceEarned).toBeCloseTo(excess * XP_ORB_VALUE_TO_ESSENCE);
  });

  it("R-9.6: an award taken while already at the cap converts in full", () => {
    const run = createRunProgression();
    run.level = PLAYER_LEVEL_CAP;
    const amount = 25;
    awardXp(run, amount);
    expect(run.level).toBe(PLAYER_LEVEL_CAP);
    expect(run.xpTotal).toBe(0);
    expect(run.pendingLevelCount).toBe(0);
    expect(run.essenceEarned).toBeCloseTo(amount * XP_ORB_VALUE_TO_ESSENCE);
  });

  it("R-9.6/R-9.7: the control — below the cap nothing converts and XP is consumed normally", () => {
    const run = createRunProgression();
    awardXp(run, xpToNext(1));
    expect(run.level).toBe(2);
    expect(run.xpTotal).toBe(0);
    expect(run.essenceEarned).toBe(0);
  });
});
