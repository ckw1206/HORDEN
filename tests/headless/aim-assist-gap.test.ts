// R-33.15 smoke test of the aim measurement harness: eight seeds, enough to show the harness
// runs, counts casts and is deterministic. It asserts no verdict: eight seeds cannot resolve the
// trigger line. The verdict is `pnpm run measure:aim` (tests/measure), over
// PAD_ASSIST_MEASURE_SEEDS paired seeds.
import { describe, expect, it } from "vitest";
import { aggregate, runAimTrial, type AimModel, type AimTrial } from "../harness/aim-noise-bot";
import { gapVerdict, pairedInterval, seedGapPct, t975 } from "../harness/paired-gap";

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const TICKS = 12000;
const MIN_FIRES = 20;

function play(model: AimModel): AimTrial[] {
  return SEEDS.map((seed) => runAimTrial(seed, model, TICKS));
}

describe("R-33.15 aim measurement harness: smoke", () => {
  it("R-33.15 casts for both models over the same seeds, deterministically", () => {
    const mouse = play("mouse");
    const pad = play("pad");
    expect(play("pad"), "the same seeds give identical numbers").toEqual(pad);
    expect(aggregate(mouse).fires).toBeGreaterThanOrEqual(MIN_FIRES);
    expect(aggregate(pad).fires).toBeGreaterThanOrEqual(MIN_FIRES);
    expect(mouse.every((t) => t.minutes > 0)).toBe(true);
  }, 600_000);

  it("R-33.15 vacuity control: a bot that turns its back on the crowd casts far less", () => {
    const away = aggregate(SEEDS.slice(0, 4).map((seed) => runAimTrial(seed, "away", TICKS)));
    const mouse = aggregate(SEEDS.slice(0, 4).map((seed) => runAimTrial(seed, "mouse", TICKS)));
    expect(mouse.firesPerMin).toBeGreaterThan(0);
    expect(away.firesPerMin, "turning away casts far less than aiming").toBeLessThan(
      mouse.firesPerMin * 0.75,
    );
  }, 600_000);
});

describe("R-33.15 the paired interval and its verdict", () => {
  it("R-33.15 t critical values match the tables", () => {
    expect(t975(9)).toBeCloseTo(2.262, 2);
    expect(t975(119)).toBeCloseTo(1.98, 3);
  });

  it("R-33.15 a seed's gap is the pad's shortfall as a percent of the mouse", () => {
    expect(seedGapPct(10, 9)).toBeCloseTo(10);
    expect(seedGapPct(10, 11)).toBeCloseTo(-10);
  });

  it("R-33.15 assist only when the LOWER bound is above the line; a straddle is inconclusive", () => {
    const line = 5;
    // 120 gaps around 20 +- 1: the interval sits well above the line.
    const above = Array.from({ length: 120 }, (_, i) => 20 + (i % 2 === 0 ? 1 : -1));
    expect(gapVerdict(pairedInterval(above), line)).toBe("assist");
    // The same mean as the line with ordinary spread: the interval straddles it.
    const straddle = Array.from({ length: 120 }, (_, i) => 6 + (i % 2 === 0 ? 9 : -9));
    const ci = pairedInterval(straddle);
    expect(ci.mean).toBeGreaterThan(line);
    expect(ci.lower).toBeLessThan(line);
    expect(gapVerdict(ci, line)).toBe("inconclusive");
    // Well below the line.
    const below = Array.from({ length: 120 }, (_, i) => -3 + (i % 2 === 0 ? 1 : -1));
    expect(gapVerdict(pairedInterval(below), line)).toBe("no assist");
  });
});
