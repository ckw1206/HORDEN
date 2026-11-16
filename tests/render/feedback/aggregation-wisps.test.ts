// R-24.11 number aggregation and R-24.6 Essence wisps.
import { describe, expect, it } from "vitest";
import {
  ESSENCE_WISP_FLIGHT_S,
  ESSENCE_WISP_LIVE_MAX,
  ESSENCE_WISP_TIER_LARGE,
  ESSENCE_WISP_TIER_MEDIUM,
  GLYPHS,
  GLYPH_FLOATS,
  MAX_GLYPHS,
  NUMBER_KIND,
  PRES_DMG_NUM_AGGREGATE_S,
  createDamageNumberPool,
  createWispPool,
  wispTier,
} from "@/render/feedback";
import { createHitFlashSink } from "@/app/run";
import type { EntityHandle } from "@/core/ids";

function text(pool: ReturnType<typeof createDamageNumberPool>): string {
  const out = new Float32Array(MAX_GLYPHS * GLYPH_FLOATS * 4);
  const n = pool.layout(out, true);
  let s = "";
  for (let i = 0; i < n; i += 1) s += GLYPHS[out[i * GLYPH_FLOATS + 6]! % 20];
  return s;
}

describe("R-24.11 number aggregation", () => {
  const pool = () => createDamageNumberPool(64);

  it("normal hits from one source on one target inside the window show one summed number", () => {
    const p = pool();
    p.spawn(0, 0, 0, 10, NUMBER_KIND.normal, 0, 0, 7, 3);
    expect(p.merge(7, 3, 5, 0)).toBe(true);
    expect(p.live).toBe(1);
    expect(text(p)).toBe("15");
  });

  it("does not merge across targets, sources, tints, kinds or past the window", () => {
    const p = pool();
    p.spawn(0, 0, 0, 10, NUMBER_KIND.normal, 0, 0, 7, 3);
    expect(p.merge(8, 3, 1, 0)).toBe(false);
    expect(p.merge(7, 4, 1, 0)).toBe(false);
    expect(p.merge(7, 3, 1, 0xff0000)).toBe(false);
    p.update(PRES_DMG_NUM_AGGREGATE_S + 0.01);
    expect(p.merge(7, 3, 1, 0)).toBe(false);
    // A crit is never merged into, and a hit with no source never merges.
    const c = pool();
    c.spawn(0, 0, 0, 10, NUMBER_KIND.crit, 0, 0, 7, 3);
    expect(c.merge(7, 3, 1, 0)).toBe(false);
    expect(c.merge(7, -1, 1, 0)).toBe(false);
  });

  it("the merged number keeps its age: it does not restart", () => {
    const p = pool();
    p.spawn(0, 0, 0, 10, NUMBER_KIND.normal, 0, 0, 7, 3);
    p.update(0.2);
    p.merge(7, 3, 5, 0);
    expect(p.age[0]).toBeCloseTo(0.2);
  });
});

describe("R-24.6 Essence wisps", () => {
  it("a wisp flies for ESSENCE_WISP_FLIGHT_S and is released; tiers follow the amount", () => {
    expect([2, ESSENCE_WISP_TIER_MEDIUM, ESSENCE_WISP_TIER_LARGE].map(wispTier)).toEqual([0, 1, 2]);
    const p = createWispPool();
    p.spawn(1, 2, 20);
    expect(p.tier[0]).toBe(2);
    p.update(ESSENCE_WISP_FLIGHT_S - 0.01);
    expect(p.live).toBe(1);
    p.update(0.02);
    expect(p.live).toBe(0);
  });

  it("past ESSENCE_WISP_LIVE_MAX the newest is dropped and counted; release-all resets", () => {
    const p = createWispPool();
    for (let i = 0; i < ESSENCE_WISP_LIVE_MAX + 3; i += 1) p.spawn(i, 0, 1);
    expect(p.live).toBe(ESSENCE_WISP_LIVE_MAX);
    expect(p.dropped).toBe(3);
    expect(p.x[0]).toBe(0);
    p.releaseAll();
    expect(p.live).toBe(0);
    for (let i = 0; i < ESSENCE_WISP_LIVE_MAX; i += 1) {
      expect(p.x[i]).toBe(0);
      expect(p.age[i]).toBe(0);
    }
  });

  it("the sink queues an EssenceBanked only when it carries a position", () => {
    const sink = createHitFlashSink(4);
    const base = {
      kind: "EssenceBanked" as const,
      tick: 1,
      amount: 4,
      reason: "enemyKill" as never,
      total: 9,
    };
    sink.emit(base as never);
    sink.emit({ ...base, x: 3, z: -2 });
    const seen: number[][] = [];
    sink.drainWisps((w) => seen.push([w.amount, w.x, w.z]));
    expect(seen).toEqual([[4, 3, -2]]);
    sink.drainWisps((w) => seen.push([w.amount, w.x, w.z]));
    expect(seen).toHaveLength(1);
    void (0 as unknown as EntityHandle);
  });
});
