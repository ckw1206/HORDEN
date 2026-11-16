// `22` §3: every skill's effect draws something, and no two skills draw the same thing.
import { describe, expect, it } from "vitest";
import {
  PHASE_IMPACT,
  PHASE_TRAVEL,
  POOL_SKILL_VFX_CAPACITY,
  VFX_PARTS_MAX,
  VFX_PRIMS,
  VFX_SETS,
  VFX_SHAPE_KEYS,
  createEffectPool,
  layoutEffects,
  shapeIndex,
} from "@/render/effects";

function buffers() {
  const cap = POOL_SKILL_VFX_CAPACITY * VFX_PARTS_MAX;
  return {
    mats: VFX_PRIMS.map(() => new Float32Array(cap * 16)),
    cols: VFX_PRIMS.map(() => new Float32Array(cap * 3)),
    counts: new Int32Array(VFX_PRIMS.length),
  };
}

/** The layout of one shape played as an impact at its mid-life, as a comparable string. */
function fingerprint(shape: string, phase: number, tNow: number): string {
  const pool = createEffectPool();
  pool.spawn(0, shapeIndex(shape as never), 1, phase, 1, 0, 0, 0, 3, 0, 0, 1, -1, false);
  pool.update(tNow);
  const b = buffers();
  layoutEffects(pool, b.mats, b.cols, b.counts, false);
  const out: number[] = [];
  b.counts.forEach((n, p) => {
    out.push(p, n);
    for (let i = 0; i < n; i += 1) {
      out.push(
        ...Array.from(b.mats[p]!.slice(i * 16, i * 16 + 16)),
        ...Array.from(b.cols[p]!.slice(i * 3, i * 3 + 3)),
      );
    }
  });
  return out.map((v) => v.toFixed(3)).join(",");
}

describe("effect layout", () => {
  it("every set's shape draws at least one part, finite and brighter than black", () => {
    for (const s of VFX_SETS) {
      const pool = createEffectPool();
      pool.spawn(0, shapeIndex(s.shape), 0, PHASE_IMPACT, 1, 0, 0, 0, 0, 0, 0, 1, -1, false);
      pool.update(0.3);
      const b = buffers();
      layoutEffects(pool, b.mats, b.cols, b.counts, false);
      const total = b.counts.reduce((a, n) => a + n, 0);
      expect(total, s.id).toBeGreaterThan(0);
      for (let p = 0; p < VFX_PRIMS.length; p += 1) {
        for (let i = 0; i < b.counts[p]! * 16; i += 1)
          expect(Number.isFinite(b.mats[p]![i])).toBe(true);
        for (let i = 0; i < b.counts[p]! * 3; i += 1)
          expect(b.cols[p]![i]).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("no two shapes draw the same picture, in any playable phase", () => {
    for (const phase of [PHASE_TRAVEL, PHASE_IMPACT]) {
      const seen = new Map<string, string>();
      for (const key of VFX_SHAPE_KEYS) {
        const fp = fingerprint(key, phase, 0.4);
        expect(seen.get(fp), `${key} == ${seen.get(fp)}`).toBeUndefined();
        seen.set(fp, key);
      }
    }
  });

  it("an effect fades out: its parts shrink toward the end of the life", () => {
    const pool = createEffectPool();
    pool.spawn(0, shapeIndex("fire_pillar"), 1, PHASE_IMPACT, 1, 0, 0, 0, 0, 0, 0, 1, -1, false);
    pool.update(0.3);
    const b = buffers();
    layoutEffects(pool, b.mats, b.cols, b.counts, false);
    // A spike's height is the matrix's y scale.
    const early = b.mats[4]![5]!;
    pool.update(0.6);
    layoutEffects(pool, b.mats, b.cols, b.counts, false);
    expect(b.mats[4]![5]!).toBeLessThan(early);
    pool.update(0.2);
    layoutEffects(pool, b.mats, b.cols, b.counts, false);
    expect(b.counts[4]).toBe(0);
  });

  it("R-25.6: reduced motion stops the spin and shrinks short flashes", () => {
    const run = (reduced: boolean) => {
      const pool = createEffectPool();
      pool.spawn(
        0,
        shapeIndex("spin_shard"),
        2,
        PHASE_IMPACT,
        0.08,
        0,
        0,
        0,
        0,
        0,
        0,
        1,
        -1,
        false,
      );
      pool.update(0.04);
      const b = buffers();
      layoutEffects(pool, b.mats, b.cols, b.counts, reduced);
      return { m: Array.from(b.mats[4]!.slice(0, 16)), c: b.cols[4]![0]! };
    };
    const full = run(false);
    const reduced = run(true);
    expect(reduced.m).not.toEqual(full.m);
    expect(reduced.m[5]!).toBeLessThan(full.m[5]!);
  });
});
