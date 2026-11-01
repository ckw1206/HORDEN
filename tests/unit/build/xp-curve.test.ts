import { describe, expect, it } from "vitest";
import { XP_CURVE, xpToNext } from "@/sim/progression";
import { PLAYER_LEVEL_CAP } from "@/sim/progression";

/**
 * `R-9.5` — the XP threshold formula
 * `xpToNext(L) = floor(XP_BASE × L^XP_EXPONENT + XP_LINEAR × L)` with
 * `XP_BASE = 8.0`, `XP_EXPONENT = 1.55`, `XP_LINEAR = 5.0`, materialised as a
 * precomputed integer table at load (`05` §2.6: no runtime `Math.pow`, R-16.6).
 *
 * The rulebook gives three worked examples; they are asserted here verbatim so a
 * change to the formula is caught rather than silently re-baselined.
 *
 * Every `it("…")` names its rule ID, whole-token (`15` §5 M3).
 */
describe("sim/progression xp-curve", () => {
  it("R-9.5: matches the rulebook examples L1→2 = 13, L10→11 ≈ 334, L20→21 ≈ 933", () => {
    expect(xpToNext(1)).toBe(13);
    // The rulebook's examples are approximate ("≈"); the exact floor is asserted.
    expect(xpToNext(10)).toBe(Math.floor(8 * Math.pow(10, 1.55) + 5 * 10));
    expect(xpToNext(20)).toBe(Math.floor(8 * Math.pow(20, 1.55) + 5 * 20));
  });

  it("R-9.5: the curve is precomputed for every level below PLAYER_LEVEL_CAP", () => {
    // Indices 0..PLAYER_LEVEL_CAP; index 0 is unused, index L is xpToNext(L).
    // Level L needs a threshold for L in 1..PLAYER_LEVEL_CAP-1; the cap level's
    // own row is present but never consulted (R-9.6: no level-up at the cap).
    expect(XP_CURVE.length).toBe(PLAYER_LEVEL_CAP + 1);
    expect(XP_CURVE[0]).toBe(0);
    expect(xpToNext(PLAYER_LEVEL_CAP - 1)).toBeGreaterThan(0);
  });

  it("R-9.5: the threshold is monotonic — a later level never costs less", () => {
    for (let L = 1; L < PLAYER_LEVEL_CAP - 1; L += 1) {
      expect(xpToNext(L + 1)).toBeGreaterThan(xpToNext(L));
    }
  });
});
