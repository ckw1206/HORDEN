/**
 * `render/materials/textures` — the procedural detail textures (`09` §10.13). L4, headless:
 * a `DataTexture` needs no GL context, so every texel is built and inspected in Vitest.
 *
 * A detail texture is one luminance channel, `PRES_DETAIL_TEX_PX` texels square, that tiles
 * seamlessly (every pattern is periodic over the texture) and is normalised to a mean of one
 * half. The material reads it as a brightness factor centred on 1 (`./library`), so a pattern
 * adds grain to the palette colour without moving its average (`09` §10.8 stays the colour
 * source). Texels are a pure function of the pattern: a lattice hash, never a random draw.
 */

import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RedFormat,
  RepeatWrapping,
  UnsignedByteType,
} from "three";

/** `PRES_DETAIL_TEX_PX`: the edge of every detail texture, texels (`09` §10.10). */
export const PRES_DETAIL_TEX_PX = 64;

/** The detail patterns, one texture each. */
export const DETAIL_PATTERNS = ["grain", "blades", "mottle", "cells", "speckle"] as const;
export type DetailPattern = (typeof DETAIL_PATTERNS)[number];

const TWO_POW_32 = 4294967296;

/** A hash of three integers in `[0, 1)`. */
function hash3(a: number, b: number, c: number): number {
  let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c + 1, 83492791);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / TWO_POW_32;
}

function wrap(i: number, period: number): number {
  return ((i % period) + period) % period;
}

/** Value noise at `(u, v)` in lattice units, periodic over `periodU × periodV` cells. */
function valueNoise(u: number, v: number, periodU: number, periodV: number, seed: number): number {
  const iu = Math.floor(u);
  const iv = Math.floor(v);
  const fu = u - iu;
  const fv = v - iv;
  const su = fu * fu * (3 - 2 * fu);
  const sv = fv * fv * (3 - 2 * fv);
  const u0 = wrap(iu, periodU);
  const u1 = wrap(iu + 1, periodU);
  const v0 = wrap(iv, periodV);
  const v1 = wrap(iv + 1, periodV);
  const a = hash3(u0, v0, seed);
  const b = hash3(u1, v0, seed);
  const c = hash3(u0, v1, seed);
  const d = hash3(u1, v1, seed);
  return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
}

/** Edge darkening of a periodic cell (Voronoi) pattern of `period²` cells at `(x, y)` in `[0, 1)`. */
function cellEdges(x: number, y: number, period: number, seed: number): number {
  const u = x * period;
  const v = y * period;
  const iu = Math.floor(u);
  const iv = Math.floor(v);
  let f1 = 9;
  let f2 = 9;
  let shade = 0;
  for (let dv = -1; dv <= 1; dv += 1) {
    for (let du = -1; du <= 1; du += 1) {
      const cu = wrap(iu + du, period);
      const cv = wrap(iv + dv, period);
      const px = iu + du + 0.15 + 0.7 * hash3(cu, cv, seed);
      const py = iv + dv + 0.15 + 0.7 * hash3(cu, cv, seed + 1);
      const d = Math.sqrt((px - u) * (px - u) + (py - v) * (py - v));
      if (d < f1) {
        f2 = f1;
        f1 = d;
        shade = hash3(cu, cv, seed + 2);
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  const edge = Math.min(1, (f2 - f1) / 0.18);
  return edge * (0.8 + 0.2 * shade);
}

/** Soft light dots, one per cell of a `period²` grid, at `(x, y)` in `[0, 1)`. */
function speckle(x: number, y: number, period: number, seed: number): number {
  const u = x * period;
  const v = y * period;
  let best = 0;
  const iu = Math.floor(u);
  const iv = Math.floor(v);
  for (let dv = -1; dv <= 1; dv += 1) {
    for (let du = -1; du <= 1; du += 1) {
      const cu = wrap(iu + du, period);
      const cv = wrap(iv + dv, period);
      const px = iu + du + 0.2 + 0.6 * hash3(cu, cv, seed);
      const py = iv + dv + 0.2 + 0.6 * hash3(cu, cv, seed + 1);
      const radius = 0.12 + 0.18 * hash3(cu, cv, seed + 2);
      const d = Math.sqrt((px - u) * (px - u) + (py - v) * (py - v)) / radius;
      if (d < 1) best = Math.max(best, 1 - d * d);
    }
  }
  return best;
}

/** Each pattern's sampler over `(x, y)` in `[0, 1)²`; periodic with period 1 on both axes. */
const PATTERN_SAMPLERS: Readonly<Record<DetailPattern, (x: number, y: number) => number>> = {
  grain: (x, y) =>
    0.65 * valueNoise(x * 16, y * 16, 16, 16, 11) + 0.35 * valueNoise(x * 32, y * 32, 32, 32, 12),
  blades: (x, y) =>
    0.7 * valueNoise(x * 32, y * 4, 32, 4, 21) + 0.3 * valueNoise(x * 16, y * 16, 16, 16, 22),
  mottle: (x, y) =>
    0.6 * valueNoise(x * 4, y * 4, 4, 4, 31) + 0.4 * valueNoise(x * 32, y * 32, 32, 32, 32),
  cells: (x, y) => 0.85 * cellEdges(x, y, 4, 41) + 0.15 * valueNoise(x * 32, y * 32, 32, 32, 42),
  speckle: (x, y) => 0.8 * speckle(x, y, 6, 51) + 0.2 * valueNoise(x * 16, y * 16, 16, 16, 52),
};

/** The raw value of `pattern` at `(x, y)` in `[0, 1)²`; periodic with period 1 on both axes. */
export function samplePattern(pattern: DetailPattern, x: number, y: number): number {
  return PATTERN_SAMPLERS[pattern](x, y);
}

/**
 * The texels of `pattern`: `PRES_DETAIL_TEX_PX²` bytes, rescaled about their mean so the mean
 * is one half and the widest excursion reaches 0 or 255.
 */
export function buildPatternTexels(pattern: DetailPattern): Uint8Array {
  const n = PRES_DETAIL_TEX_PX;
  const raw = new Float64Array(n * n);
  let sum = 0;
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const value = samplePattern(pattern, x / n, y / n);
      raw[y * n + x] = value;
      sum += value;
    }
  }
  const mean = sum / raw.length;
  let spread = 1e-6;
  for (let i = 0; i < raw.length; i += 1) spread = Math.max(spread, Math.abs(raw[i]! - mean));
  const texels = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    texels[i] = Math.round((0.5 + (0.5 * (raw[i]! - mean)) / spread) * 255);
  }
  return texels;
}

/**
 * The detail texture of `pattern`: repeat-wrapped, linear-filtered with mipmaps (it is
 * minified on the ground at distance), in no colour space (it is a factor, not a colour).
 * The caller disposes it.
 */
export function createDetailTexture(pattern: DetailPattern): DataTexture {
  const texture = new DataTexture(
    buildPatternTexels(pattern),
    PRES_DETAIL_TEX_PX,
    PRES_DETAIL_TEX_PX,
    RedFormat,
    UnsignedByteType,
  );
  texture.name = `detail:${pattern}`;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}
