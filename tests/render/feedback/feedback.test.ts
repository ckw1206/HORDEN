// Combat feedback: damage numbers (R-24.1–R-24.4, `13` §3 row 8, §5.5) and XP orb tiers (R-24.5).
import { describe, expect, it } from "vitest";
import {
  ATLAS_COLS,
  GLYPHS,
  DMG_NUM_CRIT_SCALE,
  DMG_NUM_HEIGHT_M,
  DMG_NUM_JITTER_M,
  DMG_NUM_PLAYER_SCALE,
  FEEDBACK_COLORS,
  GLYPH_FLOATS,
  MAX_GLYPHS,
  NUMBER_KIND,
  PERF_DAMAGE_NUMBERS_LIVE_MAX,
  POOL_DAMAGE_NUMBER_CAPACITY,
  XP_ORB_SCALE,
  createDamageNumberPool,
  type NumberKind,
  jitterM,
  writeAmountGlyphs,
  xpOrbTier,
} from "@/render/feedback";
import { POOL_CAPACITIES } from "@/sim/ecs/pools";
import { COLOR_FLOATS, MATRIX_FLOATS, applyXpOrbTier, createInstancePool } from "@/render/scene";

const CELLS = GLYPHS;

function format(amount: number): string {
  const out = new Uint8Array(MAX_GLYPHS);
  const n = writeAmountGlyphs(amount, out, 0);
  let s = "";
  for (let i = 0; i < n; i += 1) s += CELLS[out[i]!];
  return s;
}

/** Spawn one number of `kind` and return its laid-out glyph instances. */
function layoutOf(kind: NumberKind, amount: number): Float32Array[] {
  const pool = createDamageNumberPool(PERF_DAMAGE_NUMBERS_LIVE_MAX.high);
  pool.spawn(0, 0, 0, amount, kind, 0);
  const out = new Float32Array(MAX_GLYPHS * GLYPH_FLOATS);
  const n = pool.layout(out, true);
  const glyphs: Float32Array[] = [];
  for (let i = 0; i < n; i += 1) glyphs.push(out.slice(i * GLYPH_FLOATS, (i + 1) * GLYPH_FLOATS));
  return glyphs;
}

describe("R-24.4 number format", () => {
  it("rounds below 1,000 and uses one decimal with k / m from 1,000 / 1,000,000", () => {
    expect(format(999)).toBe("999");
    expect(format(12.4)).toBe("12");
    expect(format(1000)).toBe("1.0k");
    expect(format(12_345)).toBe("12.3k");
    expect(format(1_000_000)).toBe("1.0m");
    expect(format(999_960)).toBe("1.0m");
  });
});

describe("R-24.2 crit numbers differ from normal ones", () => {
  it("a crit and a normal hit of the same amount differ in size, colour and glyphs", () => {
    const normal = layoutOf(NUMBER_KIND.normal, 42);
    const crit = layoutOf(NUMBER_KIND.crit, 42);
    // Glyph set: the crit carries `!` and the thicker-outline atlas row.
    expect(normal.map((g) => CELLS[g[6]! % ATLAS_COLS]).join("")).toBe("42");
    expect(crit.map((g) => CELLS[g[6]! % ATLAS_COLS]).join("")).toBe("42!");
    expect(normal.every((g) => g[6]! < ATLAS_COLS)).toBe(true);
    expect(crit.every((g) => g[6]! >= ATLAS_COLS)).toBe(true);
    // Size.
    expect(normal[0]![5]).toBeCloseTo(DMG_NUM_HEIGHT_M);
    expect(crit[0]![5]).toBeCloseTo(DMG_NUM_HEIGHT_M * DMG_NUM_CRIT_SCALE);
    // Colour.
    expect(normal[0]![7]).toBeCloseTo(((FEEDBACK_COLORS.normal >> 16) & 0xff) / 255);
    expect(crit[0]!.slice(7, 10)).not.toEqual(normal[0]!.slice(7, 10));
    expect(Math.round(crit[0]![8]! * 255)).toBe((FEEDBACK_COLORS.crit >> 8) & 0xff);
  });

  it("the crit pops above its size early in life; a normal number does not", () => {
    const pool = createDamageNumberPool(PERF_DAMAGE_NUMBERS_LIVE_MAX.high);
    pool.spawn(0, 0, 0, 5, NUMBER_KIND.crit, 0);
    pool.spawn(0, 0, 0, 5, NUMBER_KIND.normal, 0);
    pool.update(0.08);
    const out = new Float32Array(4 * GLYPH_FLOATS);
    pool.layout(out, false);
    expect(out[5]).toBeGreaterThan(DMG_NUM_HEIGHT_M * DMG_NUM_CRIT_SCALE * 1.2);
    expect(out[2 * GLYPH_FLOATS + 5]).toBeCloseTo(DMG_NUM_HEIGHT_M);
  });

  it("R-24.3: an evaded hit writes the word EVADE in the hurt style, whatever the amount", () => {
    const evade = layoutOf(NUMBER_KIND.evade, 9999);
    expect(evade.map((g) => g[6])).toEqual([14, 15, 16, 17, 14]);
    expect(evade[0]![5]).toBeCloseTo(DMG_NUM_HEIGHT_M * DMG_NUM_PLAYER_SCALE);
    expect(Math.round(evade[0]![7]! * 255)).toBe((FEEDBACK_COLORS.hurt >> 16) & 0xff);
  });

  it("R-24.3: a player-side number is drawn in the hurt colour", () => {
    const hurt = layoutOf(NUMBER_KIND.hurt, 7);
    expect(Math.round(hurt[0]![7]! * 255)).toBe((FEEDBACK_COLORS.hurt >> 16) & 0xff);
    expect(Math.round(hurt[0]![8]! * 255)).toBe((FEEDBACK_COLORS.hurt >> 8) & 0xff);
  });
});

describe("damage-number pool (13 §3 row 8, §5.5)", () => {
  it("drops and counts the newest at the live cap, crit or not, and releases to zero live", () => {
    const cap = PERF_DAMAGE_NUMBERS_LIVE_MAX.high;
    const pool = createDamageNumberPool(cap);
    expect(pool.capacity).toBe(POOL_DAMAGE_NUMBER_CAPACITY);
    for (let i = 0; i < cap; i += 1)
      expect(pool.spawn(0, 0, 0, i, NUMBER_KIND.normal, 0)).toBe(true);
    expect(pool.spawn(0, 0, 0, 1, NUMBER_KIND.crit, 0)).toBe(false);
    expect(pool.live).toBe(cap);
    expect(pool.dropped).toBe(1);
    pool.releaseAll();
    expect(pool.live).toBe(0);
    expect(pool.layout(new Float32Array(cap * MAX_GLYPHS * GLYPH_FLOATS), false)).toBe(0);
    // Full reset: a freed slot carries nothing of its last number.
    expect(pool.height.every((h) => h === 0)).toBe(true);
    expect(pool.kind.every((k) => k === 0)).toBe(true);
  });

  it("the pool capacity is the one 13 §5.5 sets for the damage-number pool", () => {
    expect(POOL_DAMAGE_NUMBER_CAPACITY).toBe(POOL_CAPACITIES.damageNumber);
  });

  it("numbers age out on their own lifetime", () => {
    const pool = createDamageNumberPool(PERF_DAMAGE_NUMBERS_LIVE_MAX.high);
    pool.spawn(0, 0, 0, 1, NUMBER_KIND.normal, 0);
    pool.spawn(0, 0, 0, 1, NUMBER_KIND.crit, 0);
    pool.update(0.8);
    expect(pool.live).toBe(1); // the crit lives longer (R-24.2)
    expect(pool.kind[0]).toBe(NUMBER_KIND.crit);
    pool.update(0.2);
    expect(pool.live).toBe(0);
  });

  it("queued hits resolve to the target's head; an undrawn target is dropped and counted", () => {
    const pool = createDamageNumberPool(PERF_DAMAGE_NUMBERS_LIVE_MAX.high);
    pool.enqueue(7, 10, NUMBER_KIND.normal);
    pool.enqueue(8, 10, NUMBER_KIND.normal);
    pool.flush((handle, out) => {
      if (handle !== 7) return false;
      out.x = 1;
      out.y = 2;
      out.z = 3;
      out.index = 7;
      return true;
    }, 100);
    expect(pool.live).toBe(1);
    expect(pool.dropped).toBe(1);
    const out = new Float32Array(MAX_GLYPHS * GLYPH_FLOATS);
    pool.layout(out, true);
    expect([out[0], out[1], out[2]]).toEqual([1, 2, 3]);
  });

  it("R-24.1: the jitter is bounded and derived from index and tick only", () => {
    for (let i = 0; i < 200; i += 1)
      expect(Math.abs(jitterM(i, i * 3))).toBeLessThanOrEqual(DMG_NUM_JITTER_M);
    expect(jitterM(5, 9)).toBe(jitterM(5, 9));
    expect(jitterM(5, 9)).not.toBe(jitterM(5, 10));
  });
});

describe("R-24.5 XP orb tiers", () => {
  it("picks small / medium / large at the tier bounds", () => {
    expect([xpOrbTier(4), xpOrbTier(5), xpOrbTier(24), xpOrbTier(25)]).toEqual([0, 1, 1, 2]);
  });

  it("scales and recolours the drawn orb by tier, together", () => {
    const drawn = [1, 10, 50].map((value) => {
      const pool = createInstancePool(1);
      pool.acquire();
      pool.matrices.fill(0);
      pool.matrices[0] = 1;
      pool.matrices[5] = 1;
      pool.matrices[10] = 1;
      pool.matrices[15] = 1;
      pool.colors.fill(1);
      applyXpOrbTier(pool, value);
      return { scale: pool.matrices[0]!, color: Array.from(pool.colors.slice(0, COLOR_FLOATS)) };
    });
    expect(drawn.map((d) => d.scale)).toEqual(XP_ORB_SCALE.map((s) => Math.fround(s)));
    expect(drawn[0]!.color).not.toEqual(drawn[1]!.color);
    expect(drawn[1]!.color).not.toEqual(drawn[2]!.color);
    expect(MATRIX_FLOATS).toBe(16);
  });
});
