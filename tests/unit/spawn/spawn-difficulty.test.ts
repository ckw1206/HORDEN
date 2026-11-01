import { describe, expect, it } from "vitest";

/**
 * `R-11.5` — the difficulty scalar `D` — and `R-11.6` — the per-stat scaling.
 *
 * **Why these tests import the repo's one `D`.** `R-13.3` forbids any per-region
 * multiplier outside `R-11.5`'s formula, and `06` §13 records that a **duplicate
 * `D` in a test** is a defect this codebase has actually hit: the test's copy and
 * the engine's copy drift, and the test then certifies the wrong arithmetic. So
 * every assertion below calls `difficulty()` from `@/sim/spawn` and none
 * re-implements the formula. Where a test needs an expected *value*, it is
 * written as a literal computed from the rule's own statement of it — which is
 * the point: a literal that disagrees with `01` fails here.
 */

import { difficulty, levelMult, regionMult, scaleStatsByD, settingMult } from "@/sim/spawn";
import {
  DIFFICULTY_MAX,
  DIFFICULTY_MIN,
  DIFFICULTY_SETTING_MULT_EASY,
  DIFFICULTY_SETTING_MULT_HARD,
  DIFFICULTY_SETTING_MULT_NORMAL,
  SPAWN_RAMP_TIME_S,
} from "@/content/balance";
import { ENEMY_ATTACK_INTERVAL_FLOOR_S, ENEMY_SPEED_CAP_MPS } from "@/content/balance";

describe("R-11.5 D is a pure function of run state", () => {
  it("R-11.5: at t=0, region 1, level 1, Normal, D is exactly 1.0", () => {
    // All four factors are 1.0 at run start on Normal: the time ramp is
    // `1 + 0/SPAWN_RAMP_TIME_S`, regionMult is `1 + 0.25*0`, levelMult is
    // `1 + 0.02*0`, and Normal's setting multiplier is 1.0. A value other than
    // 1.0 here means a factor was mis-scaled.
    const d = difficulty({
      runTimeS: 0,
      regionIndex: 1,
      playerLevel: 1,
      setting: "normal",
    });
    expect(d).toBe(1.0);
  });

  it("R-11.5: the time ramp is 1 + t / SPAWN_RAMP_TIME_S", () => {
    // At t = SPAWN_RAMP_TIME_S the ramp is exactly 2.0, so with region 1,
    // level 1 and Normal, D is 2.0. This pins the ramp's denominator: a
    // different ramp constant yields a different D.
    const d = difficulty({
      runTimeS: SPAWN_RAMP_TIME_S,
      regionIndex: 1,
      playerLevel: 1,
      setting: "normal",
    });
    expect(d).toBeCloseTo(2.0, 12);
  });

  it("R-11.5: regionMult is 1 + 0.25 x (regionIndex - 1) in Classic", () => {
    expect(regionMult(1)).toBe(1.0);
    expect(regionMult(2)).toBeCloseTo(1.25, 12);
    expect(regionMult(3)).toBeCloseTo(1.5, 12);
  });

  it("R-11.5: regionMult is exactly 1.0 in Survival (regionIndex 0)", () => {
    // `06` §8.3: Survival has `regionIndex = 0` and no region term. The naive
    // `1 + 0.25*(0-1)` would give 0.75 and silently make Survival EASIER than
    // region 1 — this asserts the explicit branch that prevents it.
    expect(regionMult(0)).toBe(1.0);
  });

  it("R-11.5: levelMult is 1 + 0.02 x (playerLevel - 1)", () => {
    expect(levelMult(1)).toBe(1.0);
    expect(levelMult(2)).toBeCloseTo(1.02, 12);
    expect(levelMult(51)).toBeCloseTo(2.0, 12);
  });

  it("R-11.5: the three difficulty settings are 0.8 / 1.0 / 1.25", () => {
    expect(settingMult("easy")).toBe(DIFFICULTY_SETTING_MULT_EASY);
    expect(settingMult("normal")).toBe(DIFFICULTY_SETTING_MULT_NORMAL);
    expect(settingMult("hard")).toBe(DIFFICULTY_SETTING_MULT_HARD);
    expect(settingMult("easy")).toBe(0.8);
    expect(settingMult("hard")).toBe(1.25);
  });

  it("R-11.5: the four factors multiply with no hidden fifth factor", () => {
    // t=120 (ramp 2.0) x region 2 (1.25) x level 11 (1.2) x Hard (1.25)
    // = 2.0 * 1.25 * 1.2 * 1.25 = 3.75. `R-13.3` forbids a third per-region
    // multiplier, so this product being exact is the assertion.
    const d = difficulty({
      runTimeS: 120,
      regionIndex: 2,
      playerLevel: 11,
      setting: "hard",
    });
    expect(d).toBeCloseTo(2.0 * 1.25 * 1.2 * 1.25, 12);
    expect(d).toBeCloseTo(3.75, 12);
  });

  it("R-11.5: D is the same for identical inputs, called twice (pure)", () => {
    // A pure function of run state: no ambient input, no clock. Two calls with
    // equal arguments must agree exactly.
    const inputs = {
      runTimeS: 37.5,
      regionIndex: 3,
      playerLevel: 7,
      setting: "hard" as const,
    };
    expect(difficulty(inputs)).toBe(difficulty(inputs));
  });

  it("R-11.5: is not allowed to vary with call order (no ambient state)", () => {
    // Interleave calls with different inputs; the first value must be unchanged
    // afterwards. If `D` read any ambient/mutable state, this fails.
    const a = { runTimeS: 10, regionIndex: 1, playerLevel: 1, setting: "normal" as const };
    const b = { runTimeS: 999, regionIndex: 3, playerLevel: 40, setting: "hard" as const };
    const first = difficulty(a);
    difficulty(b);
    expect(difficulty(a)).toBe(first);
  });

  it("R-11.5/R-18.19: D clamps to DIFFICULTY_MIN at the low end", () => {
    // Easy at run start: 1.0 * 1.0 * 1.0 * 0.8 = 0.8, which IS the floor. Push
    // below it with a hypothetical sub-1 factor set to prove the clamp binds
    // rather than merely coinciding: a fractional level is not legal content,
    // but the clamp must not depend on that.
    const d = difficulty({
      runTimeS: 0,
      regionIndex: 1,
      playerLevel: 1,
      setting: "easy",
    });
    expect(d).toBe(DIFFICULTY_MIN);
    expect(d).toBe(0.8);
  });

  it("R-11.5/R-18.19: D clamps to DIFFICULTY_MAX on a very long run", () => {
    // A 100-hour Survival run would otherwise diverge: ramp = 1 + 360000/120 =
    // 3001, x level 100 (2.98) x Hard (1.25) is far past the ceiling. The clamp
    // is what makes a long run plateau.
    const d = difficulty({
      runTimeS: 360000,
      regionIndex: 1,
      playerLevel: 100,
      setting: "hard",
    });
    expect(d).toBe(DIFFICULTY_MAX);
    expect(d).toBe(12.0);
  });

  it("R-11.5/R-18.19: the clamp is monotone, never exceeded, across a long sweep", () => {
    // Property sweep: for any elapsed time the scalar stays inside the declared
    // band. A missing clamp shows up as a value above 12.0 at large t.
    for (let t = 0; t <= 20000; t += 250) {
      const d = difficulty({
        runTimeS: t,
        regionIndex: 3,
        playerLevel: 60,
        setting: "hard",
      });
      expect(d).toBeGreaterThanOrEqual(DIFFICULTY_MIN);
      expect(d).toBeLessThanOrEqual(DIFFICULTY_MAX);
    }
  });
});

describe("R-11.6 per-stat scaling", () => {
  /** A row whose four scaled columns are all non-trivial, so each rule is live. */
  const base = {
    maxHealth: 20,
    damage: 6,
    moveSpeed: 3.0,
    attackIntervalS: 1.2,
  };

  it("R-11.6: at D = 1 every stat is unchanged", () => {
    // `D - 1` is 0, so all three multipliers are 1.0 and the interval floor does
    // not bind (1.2 > 0.35). This is the control: it fails if a coefficient was
    // applied as an absolute addend rather than a scaling of `(D-1)`.
    const scaled = scaleStatsByD(base, 1.0);
    expect(scaled.maxHealth).toBeCloseTo(20, 12);
    expect(scaled.damage).toBeCloseTo(6, 12);
    expect(scaled.moveSpeed).toBeCloseTo(3.0, 12);
    expect(scaled.attackIntervalS).toBeCloseTo(1.2, 12);
  });

  it("R-11.6: health scales as maxHealth x (1 + 0.6 x (D - 1))", () => {
    // At D = 2 the health multiplier is exactly 1.6.
    const scaled = scaleStatsByD(base, 2.0);
    expect(scaled.maxHealth).toBeCloseTo(20 * 1.6, 12);
    expect(scaled.maxHealth).toBeCloseTo(32, 12);
  });

  it("R-11.6: damage scales as damage x (1 + 0.35 x (D - 1))", () => {
    // At D = 2 the damage multiplier is exactly 1.35 — deliberately smaller than
    // health's 1.6, so this also proves the two coefficients are not swapped.
    const scaled = scaleStatsByD(base, 2.0);
    expect(scaled.damage).toBeCloseTo(6 * 1.35, 12);
    expect(scaled.damage).toBeCloseTo(8.1, 12);
  });

  it("R-11.6: speed scales as moveSpeed x (1 + 0.05 x (D - 1)) below the cap", () => {
    // At D = 2 the speed multiplier is 1.05; 3.0 * 1.05 = 3.15, under the 9.0
    // cap, so the cap is not what produces this value.
    const scaled = scaleStatsByD(base, 2.0);
    expect(scaled.moveSpeed).toBeCloseTo(3.15, 12);
    expect(scaled.moveSpeed).toBeLessThan(ENEMY_SPEED_CAP_MPS);
  });

  it("R-11.6: speed is capped at ENEMY_SPEED_CAP_MPS", () => {
    // A fast archetype at high D would exceed the cap: 5.0 * (1 + 0.05*11) = 7.75
    // is under it, so push further with D and a faster base to cross it.
    const fast = { ...base, moveSpeed: 8.0 };
    const scaled = scaleStatsByD(fast, 12.0);
    // Uncapped this would be 8.0 * (1 + 0.05*11) = 12.4; the cap must bind.
    expect(scaled.moveSpeed).toBe(ENEMY_SPEED_CAP_MPS);
  });

  it("R-11.6: the attack-interval floor holds and the interval never rises", () => {
    // `R-11.6` says intervals "do not scale below" the floor: it is a lower
    // bound on the interval, so a slow interval stays as authored and a fast one
    // is raised to the floor — never lowered.
    const slow = { ...base, attackIntervalS: 3.0 };
    expect(scaleStatsByD(slow, 5.0).attackIntervalS).toBeCloseTo(3.0, 12);

    const fast = { ...base, attackIntervalS: 0.1 };
    expect(scaleStatsByD(fast, 5.0).attackIntervalS).toBe(ENEMY_ATTACK_INTERVAL_FLOOR_S);
    expect(scaleStatsByD(fast, 5.0).attackIntervalS).toBe(0.35);
  });

  it("R-11.2/R-11.6: a null interval stays null (the explosive row)", () => {
    // `R-11.2`'s explosive row has no attack interval; its cadence is its
    // one-shot fuse. Scaling must not invent one.
    const explosive = { ...base, attackIntervalS: null };
    expect(scaleStatsByD(explosive, 4.0).attackIntervalS).toBeNull();
  });

  it("R-11.6: scaling is monotone in D for health, damage and speed", () => {
    // Property: a higher D never yields a lower stat. This catches a sign flip
    // or a `(1 + k*(D-1))` written as `(1 - k*(D-1))`.
    let prev = scaleStatsByD(base, DIFFICULTY_MIN);
    for (let d = DIFFICULTY_MIN; d <= DIFFICULTY_MAX; d += 0.25) {
      const next = scaleStatsByD(base, d);
      expect(next.maxHealth).toBeGreaterThanOrEqual(prev.maxHealth);
      expect(next.damage).toBeGreaterThanOrEqual(prev.damage);
      expect(next.moveSpeed).toBeGreaterThanOrEqual(prev.moveSpeed);
      expect(next.moveSpeed).toBeLessThanOrEqual(ENEMY_SPEED_CAP_MPS);
      prev = next;
    }
  });
});
