import { describe, expect, it } from "vitest";

/**
 * `R-11.18` — elite promotion — and `R-11.20` — the MVP's two elite types.
 *
 * `R-11.18` and `R-11.20` describe **two different paths** and the tests keep
 * them apart:
 * - **random promotion** is always `elite_alpha` (it is the promotion carrier)
 *   and rolls `ELITE_RANDOM_CHANCE` per normal spawn;
 * - the **guaranteed elite-wave spawn** selects its type by `R-11.20`'s weighted
 *   table, walking ascending type id (`R-16.4`).
 *
 * `R-18.14`'s fallback is tested in both directions: a selected type present in
 * the registry is used, and one absent falls back to `elite_alpha`, then to
 * "skip the promotion and proceed with the normal spawn".
 */

import {
  eliteAlphaId,
  eliteStormshellId,
  promotedDamage,
  promotedMaxHealth,
  promotedMoveSpeed,
  Promotion,
  rollPromotion,
  selectGuaranteedElite,
} from "@/sim/spawn";
import {
  ELITE_ALPHA_WEIGHT,
  ELITE_RANDOM_CHANCE,
  ELITE_STAT_MULT,
  ELITE_STORMSHELL_WEIGHT,
  ELITE_TYPE_COUNT_MVP,
  ELITE_TYPE_IDS,
  FREEZE_IMMUNITY_ELITE_S,
} from "@/content/balance";
import { ELITE_DEFS, eliteDefsById } from "@/content/enemies/elites";
import { createRngStreams } from "@/core/rng";

function stream(seed: number) {
  return createRngStreams(seed).STREAM_SIM;
}

describe("R-11.20 the MVP has exactly two elite types", () => {
  it("R-11.20: ELITE_TYPE_COUNT_MVP is 2 and the catalogue matches", () => {
    // The rule fixes the count; this measures it over the authored records, so a
    // third elite would make the count and the catalogue disagree.
    expect(ELITE_TYPE_COUNT_MVP).toBe(2);
    expect(ELITE_DEFS.length).toBe(ELITE_TYPE_COUNT_MVP);
  });

  it("R-11.20: the two types are elite_alpha and elite_stormshell", () => {
    const ids = ELITE_DEFS.map((d) => d.id as string).sort();
    expect(ids).toEqual(["elite_alpha", "elite_stormshell"]);
  });

  it("R-16.4: ELITE_TYPE_IDS is in ascending id order", () => {
    // The guaranteed-elite draw walks this order, so it must be ascending.
    const ids = [...ELITE_TYPE_IDS];
    expect(ids).toEqual([...ids].sort());
    expect(ids).toEqual(["elite_alpha", "elite_stormshell"]);
  });

  it("R-11.20: both elites are poise 1, freeze-immune, and elite-tiered", () => {
    // `R-11.11`/`R-11.20`: elites are stagger-immune. `R-11.18`:
    // FREEZE_IMMUNITY_ELITE_S. `R-9.1`: the elite tier row.
    for (const def of ELITE_DEFS) {
      expect(def.poise).toBe(1);
      expect(def.freezeImmunityS).toBe(FREEZE_IMMUNITY_ELITE_S);
      expect(def.freezeImmunityS).toBe(5.0);
      expect(def.tier).toBe("elite");
    }
  });

  it("R-11.18/R-11.20: only elite_alpha is promotionOnly", () => {
    // `06` §6.1: `promotionOnly: true` means "never in the spawn-weight table".
    // `R-11.20`: a promoted spawn is ALWAYS elite_alpha, so it is the carrier;
    // `elite_stormshell` is reachable only from the guaranteed-elite path.
    const byId = eliteDefsById();
    expect(byId.get("elite_alpha")?.promotionOnly).toBe(true);
    expect(byId.get("elite_stormshell")?.promotionOnly).toBe(false);
  });

  it("R-11.20/06 §6.3: stormshell carries absolute stats; alpha does not", () => {
    // `01:630` makes the fixed elite's stats content-owned via
    // `baseStatOverride`; a promotion carrier derives its stats from the base it
    // promoted, so authoring absolute values for it would override that base.
    const byId = eliteDefsById();
    const stormshell = byId.get("elite_stormshell");
    const alpha = byId.get("elite_alpha");
    expect(stormshell?.baseStatOverride).toBeDefined();
    expect(stormshell?.baseStatOverride?.maxHealth).toBeGreaterThan(0);
    expect(alpha?.baseStatOverride).toBeUndefined();
  });

  it("R-11.3/06 §6.2: each elite has a non-empty modifier pool", () => {
    // `R-11.3`: an elite is "base archetype behaviour + exactly ONE
    // EliteModifier". A pool must therefore be non-empty for a draw to exist.
    for (const def of ELITE_DEFS) {
      expect(def.modifierPool.length).toBeGreaterThan(0);
    }
  });
});

describe("R-11.18 random promotion", () => {
  it("R-11.18: promotion is always elite_alpha, never stormshell", () => {
    // `R-11.20`: "a promoted spawn is always elite_alpha; elite_alpha is the
    // promotion carrier for every base archetype." Roll many times; the outcome
    // is either None or Alpha, and Alpha is the alpha id.
    const rng = stream(3);
    let promoted = 0;
    for (let i = 0; i < 20000; i += 1) {
      const p = rollPromotion(rng);
      expect(p === Promotion.None || p === Promotion.Alpha).toBe(true);
      if (p === Promotion.Alpha) promoted += 1;
    }
    expect(promoted).toBeGreaterThan(0);
    expect(eliteAlphaId()).toBe("elite_alpha");
  });

  it("R-11.18: the promotion rate is approximately ELITE_RANDOM_CHANCE", () => {
    // 0.02 per normal spawn. Over 100k rolls the observed rate must be near 2% —
    // a wide band that a rate of 0 or of 0.2 would still fail.
    const rng = stream(11);
    let promoted = 0;
    const total = 100000;
    for (let i = 0; i < total; i += 1) {
      if (rollPromotion(rng) === Promotion.Alpha) promoted += 1;
    }
    const rate = promoted / total;
    expect(rate).toBeGreaterThan(0.015);
    expect(rate).toBeLessThan(0.025);
  });

  it("R-11.18/R-16.2: every roll advances the stream, promoted or not", () => {
    // The reproducibility contract is over the NUMBER of draws a consumer makes.
    // A roll whose outcome is "no promotion" must still advance the stream, or a
    // replay's stream position would depend on the outcome.
    //
    // The check is *behavioural* rather than counting internal `nextU32` calls:
    // `rollPromotion` draws a float, and a float draw consumes more than one
    // `nextU32` internally, so counting raw u32 steps would not measure what this
    // test is about. What matters is that a second roll from the advanced stream
    // produces the same value as the second roll from an identically seeded
    // stream — i.e. both consumed the same amount.
    const a = stream(5);
    const b = stream(5);
    rollPromotion(a);
    rollPromotion(a);
    rollPromotion(b);
    rollPromotion(b);
    // Both streams have made two rolls; a third must agree.
    expect(rollPromotion(a)).toBe(rollPromotion(b));
  });

  it("R-11.18/R-16.2: a roll changes the stream state (the control)", () => {
    // Without this, the test above could pass against a roll that consumed
    // nothing at all, as long as both sides consumed nothing equally.
    //
    // The control must be sensitive to a ONE-draw difference. Comparing
    // `rollPromotion` outcomes would not be: it returns only two values, so two
    // rolls colliding is likely and the assertion would flake (it did). Comparing
    // the raw float is decisive — the first float after `n` rolls differs from the
    // first float after `n+1` unless the stream is not advancing at all.
    const untouched = stream(5);
    const rolled = stream(5);
    rollPromotion(rolled);
    expect(rolled.nextFloat()).not.toBe(untouched.nextFloat());
  });

  it("R-11.18/R-16.2: the same seed yields the same promotion sequence", () => {
    const a = stream(77);
    const b = stream(77);
    const seqA = [];
    const seqB = [];
    for (let i = 0; i < 500; i += 1) {
      seqA.push(rollPromotion(a));
      seqB.push(rollPromotion(b));
    }
    expect(seqA).toEqual(seqB);
  });

  it("R-11.18: ELITE_RANDOM_CHANCE is the rulebook's 0.02", () => {
    expect(ELITE_RANDOM_CHANCE).toBe(0.02);
  });
});

describe("R-11.20 guaranteed-elite type selection", () => {
  it("R-11.20/R-16.4: selection walks ascending id, using the declared weights", () => {
    // Over many draws both types appear, in roughly the 60/40 split the rule
    // fixes. A selector that always returned one type fails the second band.
    const rng = stream(21);
    let alphas = 0;
    let stormshells = 0;
    const total = 20000;
    for (let i = 0; i < total; i += 1) {
      const p = selectGuaranteedElite(rng, () => true);
      if (p === Promotion.Alpha) alphas += 1;
      if (p === Promotion.Stormshell) stormshells += 1;
    }
    expect(alphas).toBeGreaterThan(0);
    expect(stormshells).toBeGreaterThan(0);
    // 60/40 by `R-11.20`'s weights; a band wide enough to be robust and narrow
    // enough to fail a 50/50 or a 100/0 selector.
    expect(alphas / total).toBeGreaterThan(0.55);
    expect(alphas / total).toBeLessThan(0.65);
    expect(ELITE_ALPHA_WEIGHT).toBe(60);
    expect(ELITE_STORMSHELL_WEIGHT).toBe(40);
  });

  it("R-11.20/R-18.14: an absent stormshell falls back to elite_alpha", () => {
    // The fallback in the direction where alpha IS present: the spawn proceeds
    // as an alpha rather than being skipped.
    const rng = stream(4);
    const present = (id: string) => id === "elite_alpha";
    for (let i = 0; i < 200; i += 1) {
      const p = selectGuaranteedElite(rng, present as never);
      expect(p).toBe(Promotion.Alpha);
    }
  });

  it("R-11.20/R-18.14: both absent yields no elite (the normal spawn proceeds)", () => {
    // The negative direction: with neither elite in the registry the selection
    // reports None, so the caller spawns the normal archetype instead.
    const rng = stream(4);
    for (let i = 0; i < 200; i += 1) {
      expect(selectGuaranteedElite(rng, () => false)).toBe(Promotion.None);
    }
  });

  it("R-11.20/R-16.2: selection advances the stream at the same rate regardless of fallback", () => {
    // One draw per call, whatever fallback is taken, so the stream position stays
    // a function of the number of selections. Compared behaviourally: two
    // streams making the same selections in lockstep must agree on the next
    // selection, including when one path took a fallback.
    const a = stream(9);
    const b = stream(9);
    for (let i = 0; i < 20; i += 1) {
      selectGuaranteedElite(a, () => true);
      // The same number of calls on `b`, but through the fallback path.
      selectGuaranteedElite(b, () => false);
    }
    // Equal call counts ⇒ equal stream advance ⇒ identical next selection under
    // identical registry conditions.
    expect(selectGuaranteedElite(a, () => true)).toBe(selectGuaranteedElite(b, () => true));
  });

  it("R-11.20/R-16.2: the selection is reproducible for a seed", () => {
    const a = stream(123);
    const b = stream(123);
    const seqA = [];
    const seqB = [];
    for (let i = 0; i < 300; i += 1) {
      seqA.push(selectGuaranteedElite(a, () => true));
      seqB.push(selectGuaranteedElite(b, () => true));
    }
    expect(seqA).toEqual(seqB);
  });

  it("R-11.20: the elite ids the selector returns are the declared ones", () => {
    expect(eliteAlphaId()).toBe("elite_alpha");
    expect(eliteStormshellId()).toBe("elite_stormshell");
  });
});

describe("R-11.18/R-11.6 elite stat scaling", () => {
  it("R-11.18: promotion scales health by ELITE_STAT_MULT then D", () => {
    // base 20 x 3.0 = 60 at D=1; the `R-11.6` health factor is 1.0 there, so 60
    // isolates the multiplier from the scaling.
    expect(promotedMaxHealth(20, ELITE_STAT_MULT, 1.0)).toBeCloseTo(60, 12);
    // At D=2: 20 * 3.0 * 1.6 = 96.
    expect(promotedMaxHealth(20, ELITE_STAT_MULT, 2.0)).toBeCloseTo(96, 12);
  });

  it("R-11.18: promotion scales damage by ELITE_STAT_MULT then D", () => {
    expect(promotedDamage(6, ELITE_STAT_MULT, 1.0)).toBeCloseTo(18, 12);
    // At D=2: 6 * 3.0 * 1.35 = 24.3.
    expect(promotedDamage(6, ELITE_STAT_MULT, 2.0)).toBeCloseTo(24.3, 12);
  });

  it("R-11.18: speed is x1.0 for ELITE_STAT_MULT and scales only with D", () => {
    // `R-11.18` is explicit: speed x1.0. At D=1 the speed is the base speed
    // exactly — NOT 3x it. This is the assertion that catches an implementation
    // that applied the multiplier to every stat.
    expect(promotedMoveSpeed(3.0, 1.0)).toBeCloseTo(3.0, 12);
    // At D=2 the `R-11.6` speed factor is 1.05: 3.0 * 1.05 = 3.15, not 9.45.
    expect(promotedMoveSpeed(3.0, 2.0)).toBeCloseTo(3.15, 12);
  });

  it("R-11.18: the two elite stat helpers are not swapped", () => {
    // Health's `R-11.6` coefficient (0.6) is larger than damage's (0.35); if the
    // two helpers used the wrong coefficient this cross-check fails.
    const h = promotedMaxHealth(10, 1.0, 2.0);
    const d = promotedDamage(10, 1.0, 2.0);
    expect(h).toBeCloseTo(16, 12);
    expect(d).toBeCloseTo(13.5, 12);
    expect(h).toBeGreaterThan(d);
  });

  it("R-11.18: elite stats are monotone in D", () => {
    let prevH = promotedMaxHealth(20, ELITE_STAT_MULT, 0.8);
    let prevD = promotedDamage(6, ELITE_STAT_MULT, 0.8);
    let prevS = promotedMoveSpeed(3.0, 0.8);
    for (let d = 0.8; d <= 12; d += 0.25) {
      const h = promotedMaxHealth(20, ELITE_STAT_MULT, d);
      const dm = promotedDamage(6, ELITE_STAT_MULT, d);
      const s = promotedMoveSpeed(3.0, d);
      expect(h).toBeGreaterThanOrEqual(prevH);
      expect(dm).toBeGreaterThanOrEqual(prevD);
      expect(s).toBeGreaterThanOrEqual(prevS);
      prevH = h;
      prevD = dm;
      prevS = s;
    }
  });
});
