/**
 * `render/effects/layout` — turn the pool's live instances into per-primitive instance matrices
 * and colours (`22` §4). L4, headless: writes plain Float32Arrays, so the look is testable
 * without a GPU. Reads {@link ShapeDef} rows only; no branch on a skill id (R-25.1).
 */

import {
  PHASE_LINGER,
  PHASE_TRAVEL,
  VFX_COLOURS,
  VFX_COLOUR_TOKENS,
  VFX_REDUCED_FLASH_MULT,
} from "./constants";
import {
  CRIT_BURST_S,
  ESSENCE_WISP_FLIGHT_S,
  WISP_ARC_M,
  WISP_TRAIL_ORBS,
  WISP_SIZE_M,
  type WispPool,
} from "@/render/feedback";
import type { EffectPool } from "./pool";
import { VFX_PARTS_MAX, VFX_PRIMS, VFX_SHAPES, type ShapeDef, type VfxShapeKey } from "./shapes";

/** Shape keys in table order: the pool stores an index into this list. */
export const VFX_SHAPE_KEYS = Object.keys(VFX_SHAPES) as VfxShapeKey[];
const SHAPE_DEFS: ShapeDef[] = VFX_SHAPE_KEYS.map((k) => VFX_SHAPES[k]);

/** Index of a shape key in {@link VFX_SHAPE_KEYS}. */
export function shapeIndex(key: VfxShapeKey): number {
  return VFX_SHAPE_KEYS.indexOf(key);
}

/** Phase index → how the shape is played: size factor, whether the anchor travels. */
const PHASE_SIZE = [0.7, 1, 1, 0.9] as const;
/** Presentation choices (no rule IDs): an overall size factor and the thinnest a bar draws, metres. */
const SIZE_BOOST = 1.5;
const BAR_MIN_M = 0.1;

/** Instances one primitive can hold. */
export const PRIM_CAPACITY_FACTOR = VFX_PARTS_MAX;

/** An sRGB hex as three linear floats: instance colours are linear, the output converts back. */
function linear(hex: number): [number, number, number] {
  const c = (v: number): number => Math.pow(v / 255, 2.2);
  return [c((hex >> 16) & 0xff), c((hex >> 8) & 0xff), c(hex & 0xff)];
}
const RGB_PRIMARY = VFX_COLOUR_TOKENS.map((t) => linear(VFX_COLOURS[t].primary));
const RGB_ACCENT = VFX_COLOUR_TOKENS.map((t) => linear(VFX_COLOURS[t].accent));

/** Matrix floats and colour floats per instance. */
export const MATRIX_FLOATS = 16;
export const RGB_FLOATS = 3;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Write every live part into `mats[prim]` / `cols[prim]` and its count into `counts[prim]`
 * (primitive order is {@link VFX_PRIMS}'). A part fades by shrinking, so the meshes can be opaque. Under `reducedMotion` nothing spins and short flashes shrink
 * (R-25.6).
 */
export function layoutEffects(
  pool: EffectPool,
  mats: readonly Float32Array[],
  cols: readonly Float32Array[],
  counts: Int32Array,
  reducedMotion: boolean,
): void {
  counts.fill(0);
  for (let e = 0; e < pool.live; e += 1) {
    const def = SHAPE_DEFS[pool.shapeIdx[e]!]!;
    const prim = VFX_PRIMS.indexOf(def.prim);
    const ph = pool.phase[e]!;
    const life = pool.life[e]!;
    const t = clamp01(pool.age[e]! / life);
    // R-25.6: a flash is an effect no longer than the crit burst; the opaque meshes shrink it.
    const flash = reducedMotion && life <= CRIT_BURST_S ? VFX_REDUCED_FLASH_MULT : 1;
    const size = pool.scale[e]! * PHASE_SIZE[ph]! * SIZE_BOOST * flash;
    const travel = ph === PHASE_TRAVEL;
    const spin = reducedMotion ? 0 : def.spin;
    const heading = pool.yaw[e]!;
    const hx = Math.sin(heading);
    const hz = Math.cos(heading);
    const ax = pool.x[e]! + (travel ? pool.dx[e]! * t : 0);
    const az = pool.z[e]! + (travel ? pool.dz[e]! * t : 0);
    const full = def.spread >= 6.2;
    const n = def.parts;
    const buf = mats[prim]!;
    const col = cols[prim]!;
    for (let k = 0; k < n; k += 1) {
      const off = n > 1 ? (def.stagger * k) / n : 0;
      const lt = clamp01((t - off) / (1 - off));
      if (t < off) continue;
      const frac = n > 1 ? k / (n - 1) : 0;
      const a =
        def.angle0 +
        (n > 1 ? (full ? (def.spread * k) / n : def.spread * (frac - 0.5)) : 0) +
        spin * pool.age[e]!;
      const ang = heading + a;
      const r = def.r0 + (def.r1 - def.r0) * lt;
      const flat = prim === 2 || prim === 3; // ring, crescent: centred on the anchor
      const along = def.along * frac * (travel ? -1 : 1);
      const dirX = Math.sin(ang);
      const dirZ = Math.cos(ang);
      const px = ax + (flat ? 0 : dirX * r) + hx * along;
      const pz = az + (flat ? 0 : dirZ * r) + hz * along;
      const py = pool.y[e]! + def.y0 + def.rise * lt;
      // A part fades by shrinking: the meshes are opaque, so a colour fade would read as a
      // dark smudge against a bright ground. Flat shapes hold their size until the last quarter.
      const fade = ph === PHASE_LINGER ? Math.min(1, (1 - lt) * 4) : Math.pow(1 - lt, def.fadePow);
      const hold = flat ? Math.min(1, fade * 4) : fade;
      const sz = (def.size0 + (def.size1 - def.size0) * lt) * size * hold;
      let sx = sz;
      let sy = sz;
      let sw = sz;
      if (prim === 1) {
        sw = sz * def.aspect * 6;
        sx = sy = Math.max(sz, BAR_MIN_M);
      } else if (prim === 4) sy = sz * def.aspect;
      else if (flat) {
        const rr = Math.max(r * (1 - 0.18 * k) * hold, 0.02) * size;
        sx = rr;
        sy = 1;
        sw = rr;
      }
      const c = Math.cos(prim === 1 || prim === 3 ? ang : 0);
      const s = Math.sin(prim === 1 || prim === 3 ? ang : 0);
      const i = counts[prim]!;
      if (i >= pool.capacity * PRIM_CAPACITY_FACTOR) continue;
      const o = i * MATRIX_FLOATS;
      buf[o] = c * sx;
      buf[o + 1] = 0;
      buf[o + 2] = -s * sx;
      buf[o + 3] = 0;
      buf[o + 4] = 0;
      buf[o + 5] = sy;
      buf[o + 6] = 0;
      buf[o + 7] = 0;
      buf[o + 8] = s * sw;
      buf[o + 9] = 0;
      buf[o + 10] = c * sw;
      buf[o + 11] = 0;
      buf[o + 12] = px;
      buf[o + 13] = py;
      buf[o + 14] = pz;
      buf[o + 15] = 1;
      const rgb =
        def.accentEvery > 0 && k % def.accentEvery === def.accentEvery - 1
          ? RGB_ACCENT[pool.colourIdx[e]!]!
          : RGB_PRIMARY[pool.colourIdx[e]!]!;
      const co = i * RGB_FLOATS;
      col[co] = rgb[0]!;
      col[co + 1] = rgb[1]!;
      col[co + 2] = rgb[2]!;
      counts[prim] = i + 1;
    }
  }
}

const WISP_RGB = linear(VFX_COLOURS.arcane.primary);

/**
 * R-24.6 — append every live wisp to the orb primitive's buffers (`counts[0]`): a wisp arcs from
 * its start to `(px, py, pz)`, and a large one trails sparkle orbs behind it. Returns nothing;
 * the orb count grows.
 */
export function layoutWisps(
  wisps: WispPool,
  px: number,
  py: number,
  pz: number,
  mats: readonly Float32Array[],
  cols: readonly Float32Array[],
  counts: Int32Array,
): void {
  const buf = mats[0]!;
  const col = cols[0]!;
  for (let w = 0; w < wisps.live; w += 1) {
    const orbs = wisps.tier[w] === 2 ? 1 + WISP_TRAIL_ORBS : 1;
    for (let k = 0; k < orbs; k += 1) {
      const t = clamp01(wisps.age[w]! / ESSENCE_WISP_FLIGHT_S - k * 0.07);
      const i = counts[0]!;
      if (i * MATRIX_FLOATS + MATRIX_FLOATS > buf.length) return;
      const size = WISP_SIZE_M[wisps.tier[w]!]! * (k === 0 ? 1 : 0.6 - k * 0.12);
      const o = i * MATRIX_FLOATS;
      buf.fill(0, o, o + MATRIX_FLOATS);
      buf[o] = size;
      buf[o + 5] = size;
      buf[o + 10] = size;
      buf[o + 12] = wisps.x[w]! + (px - wisps.x[w]!) * t;
      buf[o + 13] = py + 0.4 + (1 - 0.4) * t + WISP_ARC_M * 4 * t * (1 - t);
      buf[o + 14] = wisps.z[w]! + (pz - wisps.z[w]!) * t;
      buf[o + 15] = 1;
      const co = i * RGB_FLOATS;
      col[co] = WISP_RGB[0];
      col[co + 1] = WISP_RGB[1];
      col[co + 2] = WISP_RGB[2];
      counts[0] = i + 1;
    }
  }
}
