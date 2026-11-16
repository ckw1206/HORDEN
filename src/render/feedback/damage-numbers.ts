/**
 * `render/feedback/damage-numbers` — the pooled world-space damage numbers (`09` §7.2, §15.1,
 * R-24.1–R-24.4). L4, headless: struct-of-arrays state and the per-glyph instance layout; the
 * three.js mesh that draws the layout is `number-mesh`.
 *
 * The pool holds `POOL_DAMAGE_NUMBER_CAPACITY` numbers and admits at most the tier's
 * `PERF_DAMAGE_NUMBERS_LIVE_MAX`; at that cap the newest number is dropped and counted, crit or
 * not (`13` §3 row 8). Live numbers are dense in `[0, live)`; an expired one is swap-removed.
 * Nothing here allocates after construction (`AGENTS.md` §4).
 */

import {
  DMG_NUM_RISE_M,
  MAX_GLYPHS,
  GLYPH_BANG,
  NUMBER_KIND,
  POOL_DAMAGE_NUMBER_CAPACITY,
  PRES_DMG_NUM_AGGREGATE_S,
  fadeAlpha,
  jitterM,
  numberStyle,
  popFactor,
  writeAmountGlyphs,
  writeEvadeGlyphs,
  ATLAS_COLS,
  type NumberKind,
  type NumberStyle,
} from "./rules";

/** Presentation choice (no rule ID): a glyph's advance as a fraction of its height. */
export const GLYPH_ADVANCE = 0.62;

/** Floats per glyph instance: centre xyz, offset xy, size, cell, rgb, alpha. */
export const GLYPH_FLOATS = 11;

/** Resolves a target's head position into `out`; returns `false` when it is not drawn. */
export type HeadLookup = (handle: number, out: HeadPoint) => boolean;

/** A world point plus the slot index the R-24.1 jitter is derived from. */
export interface HeadPoint {
  x: number;
  y: number;
  z: number;
  index: number;
}

/** The pool. Every array is read-only to callers. */
export interface DamageNumberPool {
  readonly capacity: number;
  /** The live cap in force (`13` §3 row 8). */
  liveCap: number;
  /** Numbers live now. */
  readonly live: number;
  /** Numbers refused at the live cap or with no drawn target, since construction. */
  readonly dropped: number;
  readonly kind: Uint8Array;
  readonly height: Float32Array;
  readonly age: Float32Array;
  readonly lifetime: Float32Array;
  /** Queue a hit on `handle`; it becomes a number at the next {@link flush}. */
  enqueue(handle: number, amount: number, kind: NumberKind, tint?: number, source?: number): void;
  /** Turn the queue into numbers, resolving each target's head with `lookup` at `tick`. */
  flush(lookup: HeadLookup, tick: number): void;
  /** Spawn one number at a world point; returns `false` when dropped at the cap. */
  spawn(
    x: number,
    y: number,
    z: number,
    amount: number,
    kind: NumberKind,
    jitter: number,
    tint?: number,
    target?: number,
    source?: number,
  ): boolean;
  /**
   * R-24.11: add `amount` to the live normal number of the same `target`, `source` and tint still
   * inside the aggregation window; returns `false` when there is none (the caller spawns).
   */
  merge(target: number, source: number, amount: number, tint: number): boolean;
  /** Age every live number by `dtSeconds` and release the expired ones. */
  update(dtSeconds: number): void;
  /**
   * Write one instance per glyph into `out` (`GLYPH_FLOATS` each); returns the instance count.
   * Under `reducedMotion` a number neither rises nor pops (`09` §15.1).
   */
  layout(out: Float32Array, reducedMotion: boolean): number;
  /** Release every number and empty the queue. */
  releaseAll(): void;
}

/** Build a pool of `capacity` admitting at most `liveCap` live numbers. */
export function createDamageNumberPool(
  liveCap: number,
  capacity: number = POOL_DAMAGE_NUMBER_CAPACITY,
): DamageNumberPool {
  const x = new Float32Array(capacity);
  const y = new Float32Array(capacity);
  const z = new Float32Array(capacity);
  const jitter = new Float32Array(capacity);
  const age = new Float32Array(capacity);
  const lifetime = new Float32Array(capacity);
  const height = new Float32Array(capacity);
  const color = new Uint32Array(capacity);
  const kind = new Uint8Array(capacity);
  const outlineRow = new Uint8Array(capacity);
  const pop = new Uint8Array(capacity);
  const glyphs = new Uint8Array(capacity * MAX_GLYPHS);
  const glyphCount = new Uint8Array(capacity);
  // The pending queue: one frame's hits, at most the pool's capacity.
  const qHandle = new Float64Array(capacity);
  const qAmount = new Float64Array(capacity);
  const qKind = new Uint8Array(capacity);
  const qTint = new Uint32Array(capacity);
  const qSource = new Float64Array(capacity);
  // R-24.11: the aggregation key and the running sum of each live number.
  const tgt = new Float64Array(capacity);
  const src = new Float64Array(capacity);
  const sum = new Float64Array(capacity);
  const tintOf = new Uint32Array(capacity);
  let queued = 0;
  let live = 0;
  let dropped = 0;
  const style: NumberStyle = {
    height: 0,
    color: 0,
    lifetimeS: 0,
    outlineRow: 0,
    bang: false,
    pop: false,
  };
  const head: HeadPoint = { x: 0, y: 0, z: 0, index: 0 };

  function release(i: number): void {
    const last = live - 1;
    if (i !== last) {
      x[i] = x[last]!;
      y[i] = y[last]!;
      z[i] = z[last]!;
      jitter[i] = jitter[last]!;
      age[i] = age[last]!;
      lifetime[i] = lifetime[last]!;
      height[i] = height[last]!;
      color[i] = color[last]!;
      kind[i] = kind[last]!;
      outlineRow[i] = outlineRow[last]!;
      pop[i] = pop[last]!;
      glyphCount[i] = glyphCount[last]!;
      tgt[i] = tgt[last]!;
      src[i] = src[last]!;
      sum[i] = sum[last]!;
      tintOf[i] = tintOf[last]!;
      glyphs.copyWithin(i * MAX_GLYPHS, last * MAX_GLYPHS, (last + 1) * MAX_GLYPHS);
    }
    // Full reset of the freed slot.
    x[last] = 0;
    y[last] = 0;
    z[last] = 0;
    jitter[last] = 0;
    age[last] = 0;
    lifetime[last] = 0;
    height[last] = 0;
    color[last] = 0;
    kind[last] = 0;
    outlineRow[last] = 0;
    pop[last] = 0;
    glyphCount[last] = 0;
    tgt[last] = 0;
    src[last] = 0;
    sum[last] = 0;
    tintOf[last] = 0;
    live = last;
  }

  const pool: DamageNumberPool = {
    capacity,
    liveCap: Math.min(liveCap, capacity),
    get live() {
      return live;
    },
    get dropped() {
      return dropped;
    },
    kind,
    height,
    age,
    lifetime,

    enqueue(handle, amount, k, tint = 0, source = -1): void {
      if (queued >= capacity) {
        dropped += 1;
        return;
      }
      qHandle[queued] = handle;
      qAmount[queued] = amount;
      qKind[queued] = k;
      qTint[queued] = tint;
      qSource[queued] = source;
      queued += 1;
    },

    flush(lookup, tick): void {
      for (let i = 0; i < queued; i += 1) {
        if (!lookup(qHandle[i]!, head)) {
          dropped += 1;
          continue;
        }
        if (
          qKind[i] === NUMBER_KIND.normal &&
          pool.merge(qHandle[i]!, qSource[i]!, qAmount[i]!, qTint[i]!)
        ) {
          continue;
        }
        pool.spawn(
          head.x,
          head.y,
          head.z,
          qAmount[i]!,
          qKind[i]! as NumberKind,
          jitterM(head.index, tick),
          qTint[i]!,
          qHandle[i]!,
          qSource[i]!,
        );
      }
      queued = 0;
    },

    spawn(px, py, pz, amount, k, j, tint = 0, target = -1, source = -1): boolean {
      if (live >= pool.liveCap) {
        dropped += 1;
        return false;
      }
      const i = live;
      numberStyle(k, style);
      x[i] = px;
      y[i] = py;
      z[i] = pz;
      jitter[i] = j;
      age[i] = 0;
      lifetime[i] = style.lifetimeS;
      height[i] = style.height;
      // R-24.1: only a normal number takes the element tint; crit and hurt keep their tokens.
      color[i] = k === NUMBER_KIND.normal && tint !== 0 ? tint : style.color;
      kind[i] = k;
      outlineRow[i] = style.outlineRow;
      pop[i] = style.pop ? 1 : 0;
      let n =
        k === NUMBER_KIND.evade
          ? writeEvadeGlyphs(glyphs, i * MAX_GLYPHS)
          : writeAmountGlyphs(amount, glyphs, i * MAX_GLYPHS);
      if (style.bang) {
        glyphs[i * MAX_GLYPHS + n] = GLYPH_BANG;
        n += 1;
      }
      glyphCount[i] = n;
      tgt[i] = target;
      src[i] = source;
      sum[i] = amount;
      tintOf[i] = tint;
      live += 1;
      return true;
    },

    merge(target, source, amount, tint): boolean {
      if (target < 0 || source < 0) return false;
      for (let i = 0; i < live; i += 1) {
        if (kind[i] !== NUMBER_KIND.normal) continue;
        if (tgt[i] !== target || src[i] !== source || tintOf[i] !== tint) continue;
        if (age[i]! >= PRES_DMG_NUM_AGGREGATE_S) continue;
        sum[i] = sum[i]! + amount;
        glyphCount[i] = writeAmountGlyphs(sum[i]!, glyphs, i * MAX_GLYPHS);
        return true;
      }
      return false;
    },

    update(dt): void {
      const step = dt > 0 ? dt : 0;
      for (let i = live - 1; i >= 0; i -= 1) {
        age[i] = age[i]! + step;
        if (age[i]! >= lifetime[i]!) release(i);
      }
    },

    layout(out, reducedMotion): number {
      let n = 0;
      for (let i = 0; i < live; i += 1) {
        const a = age[i]!;
        const t = a / lifetime[i]!;
        const size = height[i]! * (pop[i] === 1 && !reducedMotion ? popFactor(a) : 1);
        const rise = reducedMotion ? 0 : DMG_NUM_RISE_M * t;
        const alpha = fadeAlpha(a, lifetime[i]!);
        const rgb = color[i]!;
        const count = glyphCount[i]!;
        const advance = size * GLYPH_ADVANCE;
        const start = jitter[i]! - (advance * (count - 1)) / 2;
        const cellBase = outlineRow[i]! * ATLAS_COLS;
        for (let g = 0; g < count; g += 1) {
          const o = n * GLYPH_FLOATS;
          out[o] = x[i]!;
          out[o + 1] = y[i]! + rise;
          out[o + 2] = z[i]!;
          out[o + 3] = start + advance * g;
          out[o + 4] = 0;
          out[o + 5] = size;
          out[o + 6] = cellBase + glyphs[i * MAX_GLYPHS + g]!;
          out[o + 7] = ((rgb >> 16) & 0xff) / 255;
          out[o + 8] = ((rgb >> 8) & 0xff) / 255;
          out[o + 9] = (rgb & 0xff) / 255;
          out[o + 10] = alpha;
          n += 1;
        }
      }
      return n;
    },

    releaseAll(): void {
      while (live > 0) release(live - 1);
      queued = 0;
    },
  };
  return pool;
}

export { NUMBER_KIND };
