/**
 * `render/effects/layout` — turn the pool's live instances into per-primitive instance matrices,
 * colours and effect parameters (`22` §4). L4, headless: writes plain Float32Arrays, so the look
 * is testable without a GPU. Reads {@link Layer} rows only; no branch on a skill id (R-25.1).
 */

import {
  PHASE_CAST,
  PHASE_IMPACT,
  PHASE_LINGER,
  PHASE_TRAVEL,
  RING_INNER,
  VFX_COLOURS,
  VFX_COLOUR_TOKENS,
  VFX_REDUCED_FLASH_MULT,
} from "./constants";
import {
  CRIT_BURST_S,
  ESSENCE_WISP_FLIGHT_S,
  WISP_ARC_M,
  WISP_HALO_SCALE,
  WISP_PULSE_AMP,
  WISP_PULSE_HZ,
  WISP_TRAIL_ORBS,
  WISP_SIZE_M,
  type WispPool,
} from "@/render/feedback";
import { ABILITY_DEFS } from "@/content/abilities";
import type { AttachedBodies } from "./attached";
import { ARROW_GLOW_RGB } from "./arrow-glow";
import type { EffectPool } from "./pool";
import { VFX_SETS } from "./sets";
import {
  PRIM_AXIS,
  VFX_BURSTS,
  VFX_MUZZLES,
  VFX_PRIMS,
  VFX_SHAPES,
  type Layer,
  type ShapeDef,
  type VfxShapeKey,
} from "./shapes";

/** Shape keys in table order: the pool stores an index into this list. */
export const VFX_SHAPE_KEYS = Object.keys(VFX_SHAPES) as VfxShapeKey[];
const SHAPE_DEFS: ShapeDef[] = VFX_SHAPE_KEYS.map((k) => VFX_SHAPES[k]);

/** Index of a shape key in {@link VFX_SHAPE_KEYS}. */
export function shapeIndex(key: VfxShapeKey): number {
  return VFX_SHAPE_KEYS.indexOf(key);
}

/** The layers a shape draws in each phase: its own override, else the element's table (R-25.2). */
export function layersOf(shapeIdx: number, colourIdx: number, phase: number): readonly Layer[] {
  const def = SHAPE_DEFS[shapeIdx]!;
  const token = VFX_COLOUR_TOKENS[colourIdx]!;
  if (phase === PHASE_CAST) return def.cast ?? VFX_MUZZLES[token];
  if (phase === PHASE_IMPACT) return def.hit ?? VFX_BURSTS[token];
  if (phase === PHASE_LINGER) return def.linger ?? def.body;
  return def.body;
}

/** The shape and colour index of each set slot, for bodies that name only the set. */
const SET_SHAPE_IDX = VFX_SETS.map((d) => VFX_SHAPE_KEYS.indexOf(d.shape));
const SET_COLOUR_IDX = VFX_SETS.map((d) => VFX_COLOUR_TOKENS.indexOf(d.colour));

/**
 * R-25.12: each set's reach, metres, read from its skill's content record: the range of a line or
 * a cone, else the radius; `0` for a set with no reach (a dash style, a single-target skill).
 * `AbilityFired` carries no radius, so an upgraded radius is not shown.
 */
export const SET_REACH: Float32Array = (() => {
  const out = new Float32Array(VFX_SETS.length);
  for (const def of ABILITY_DEFS) {
    const line = def.shape === "cone" || def.deliveryKind === "ground_line";
    VFX_SETS.forEach((set, i) => {
      if (set.skillId === def.id) out[i] = line ? def.range : def.radiusM;
      // D-652: a max-level look spans the radius its level track grows to.
      if (set.variantOf === def.id) {
        const grown = def.upgradeTrack.reduce((sum, e) => sum + (e.radiusAdd ?? 0), 0);
        out[i] = line ? def.range : def.radiusM + grown;
      }
    });
  }
  return out;
})();

/** R-25.12: how far a set's reach layers scale on shape `shapeIdx`; 1 without a reach or a `refM`. */
function reachScale(set: number, shapeIdx: number): number {
  const refM = SHAPE_DEFS[shapeIdx]!.refM ?? 0;
  const reach = set >= 0 && set < SET_REACH.length ? SET_REACH[set]! : 0;
  return refM > 0 && reach > 0 ? reach / refM : 1;
}

/** Presentation choice (R-25.8): the overall size factor. */
export const SIZE_BOOST = 1.8;
const PRIM_INDEX: Readonly<Record<string, number>> = Object.fromEntries(
  VFX_PRIMS.map((p, i) => [p, i]),
);
const RING_PRIM = PRIM_INDEX["ring"]!;
/** The shared smoke grey, sRGB. */
const SMOKE_RGB: readonly [number, number, number] = [0.62, 0.58, 0.64];
/** The steel of a Physical arrow's shaft (R-32.3), sRGB: a hued grey, not the near-white token. */
const STEEL_RGB: readonly [number, number, number] = [0.42, 0.52, 0.68];
/** The scorch and crack colour of a ground mark (R-32.5), sRGB. */
const DARK_RGB: readonly [number, number, number] = [0.1, 0.08, 0.08];

/** An sRGB hex as three floats; the effect shader writes them to the canvas as they are. */
function rgbOf(hex: number): [number, number, number] {
  return [((hex >> 16) & 0xff) / 255, ((hex >> 8) & 0xff) / 255, (hex & 0xff) / 255];
}
const RGB_PRIMARY = VFX_COLOUR_TOKENS.map((t) => rgbOf(VFX_COLOURS[t].primary));
const RGB_ACCENT = VFX_COLOUR_TOKENS.map((t) => rgbOf(VFX_COLOURS[t].accent));

/** Floats per instance in the matrix, colour and effect-parameter buffers. */
export const MATRIX_FLOATS = 16;
export const RGB_FLOATS = 3;
/** Effect parameters: opacity, age in seconds, a per-part seed and the flicker amount. */
export const FX_FLOATS = 4;

/**
 * The sprite word of a layer, one float: the cell, plus 64 × the flipbook frame count and 1024 ×
 * its fps (R-32.1). A single-cell sprite is its cell number (under 64), so the word is its own.
 */
function spriteCode(lay: Layer): number {
  return lay.frames > 0 ? lay.sprite + 64 * lay.frames + 1024 * lay.fps : lay.sprite;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Write one part into primitive `prim`'s buffers. The part's length axis points along `ang`
 * tilted nose-down by `pitch`; `sx`, `sy`, `sw` scale its side, up and length axes.
 */
export function putPart(
  mats: readonly Float32Array[],
  cols: readonly Float32Array[],
  fxs: readonly Float32Array[],
  counts: Int32Array,
  prim: number,
  px: number,
  py: number,
  pz: number,
  ang: number,
  pitch: number,
  sx: number,
  sy: number,
  sw: number,
  rgb: readonly number[],
  alpha: number,
  age: number,
  seed: number,
  flicker: number,
): void {
  const buf = mats[prim]!;
  const i = counts[prim]!;
  const o = i * MATRIX_FLOATS;
  if (o + MATRIX_FLOATS > buf.length) return;
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const cp = pitch === 0 ? 1 : Math.cos(pitch);
  const sp = pitch === 0 ? 0 : Math.sin(pitch);
  buf[o] = c * sx;
  buf[o + 1] = 0;
  buf[o + 2] = -s * sx;
  buf[o + 3] = 0;
  buf[o + 4] = s * sp * sy;
  buf[o + 5] = cp * sy;
  buf[o + 6] = c * sp * sy;
  buf[o + 7] = 0;
  buf[o + 8] = s * cp * sw;
  buf[o + 9] = -sp * sw;
  buf[o + 10] = c * cp * sw;
  buf[o + 11] = 0;
  buf[o + 12] = px;
  buf[o + 13] = py;
  buf[o + 14] = pz;
  buf[o + 15] = 1;
  const co = i * RGB_FLOATS;
  const col = cols[prim]!;
  col[co] = rgb[0]!;
  col[co + 1] = rgb[1]!;
  col[co + 2] = rgb[2]!;
  const fo = i * FX_FLOATS;
  const fx = fxs[prim]!;
  fx[fo] = alpha;
  fx[fo + 1] = age;
  fx[fo + 2] = seed;
  fx[fo + 3] = flicker;
  counts[prim] = i + 1;
}

/**
 * Write every live part into `mats[prim]` / `cols[prim]` / `fxs[prim]` and its count into
 * `counts[prim]` (primitive order is {@link VFX_PRIMS}). A part fades by shrinking and by its
 * opacity. Under `reducedMotion` nothing spins, repeats or flickers and short flashes shrink
 * (R-25.6).
 */
export function layoutEffects(
  pool: EffectPool,
  mats: readonly Float32Array[],
  cols: readonly Float32Array[],
  fxs: readonly Float32Array[],
  counts: Int32Array,
  reducedMotion: boolean,
  append = false,
): void {
  if (!append) counts.fill(0);
  for (let e = 0; e < pool.live; e += 1) {
    layoutOne(
      mats,
      cols,
      fxs,
      counts,
      reducedMotion,
      e,
      pool.setIdx[e]!,
      pool.shapeIdx[e]!,
      pool.colourIdx[e]!,
      pool.phase[e]!,
      pool.life[e]!,
      pool.age[e]!,
      -1,
      pool.scale[e]!,
      pool.x[e]!,
      pool.y[e]!,
      pool.z[e]!,
      pool.dx[e]!,
      pool.dz[e]!,
      pool.yaw[e]!,
    );
  }
}

/** The point of its flight an attached body is drawn at: a trail behind a head, mid-flight (R-32.2). */
const ATTACHED_T = 0.35;

/**
 * R-32.2: append the travel layers of every projectile body at the projectile's own position
 * (after {@link layoutEffects}, which zeroes the counts). `clock` is the render clock in seconds:
 * the body's flicker, spin and repeats run on it, and a flipbook plays from it. Does not allocate.
 */
export function layoutAttached(
  bodies: AttachedBodies,
  mats: readonly Float32Array[],
  cols: readonly Float32Array[],
  fxs: readonly Float32Array[],
  counts: Int32Array,
  reducedMotion: boolean,
  clock: number,
): void {
  for (let b = 0; b < bodies.count; b += 1) {
    const set = bodies.setIdx[b]!;
    const glow = bodies.glow[b]!;
    layoutOne(
      mats,
      cols,
      fxs,
      counts,
      reducedMotion,
      b + 1000,
      set,
      SET_SHAPE_IDX[set]!,
      SET_COLOUR_IDX[set]!,
      PHASE_TRAVEL,
      1,
      clock,
      ATTACHED_T,
      1,
      bodies.x[b]!,
      bodies.y[b]!,
      bodies.z[b]!,
      0,
      0,
      bodies.yaw[b]!,
      glow >= 0 ? (ARROW_GLOW_RGB[glow] ?? null) : null,
    );
  }
}

/** One instance's layers: the body of {@link layoutEffects}. `tFixed >= 0` pins the life fraction. */
function layoutOne(
  mats: readonly Float32Array[],
  cols: readonly Float32Array[],
  fxs: readonly Float32Array[],
  counts: Int32Array,
  reducedMotion: boolean,
  e: number,
  set: number,
  shapeIdx: number,
  colourIdx: number,
  ph: number,
  life: number,
  age: number,
  tFixed: number,
  scale: number,
  x: number,
  y: number,
  z: number,
  dx: number,
  dz: number,
  yaw: number,
  glowRgb: readonly [number, number, number] | null = null,
): void {
  const layers = layersOf(shapeIdx, colourIdx, ph);
  const t = tFixed >= 0 ? tFixed : clamp01(age / life);
  // R-25.6: a flash is an effect no longer than the crit burst; it shrinks.
  const flash = reducedMotion && life <= CRIT_BURST_S ? VFX_REDUCED_FLASH_MULT : 1;
  const size = scale * SIZE_BOOST * flash;
  const travel = ph === PHASE_TRAVEL;
  const heading = yaw;
  const hx = Math.sin(heading);
  const hz = Math.cos(heading);
  const ax = x + (travel ? dx * t : 0);
  const az = z + (travel ? dz * t : 0);
  const ground = y;
  const reachM = reachScale(set, shapeIdx);
  for (let li = 0; li < layers.length; li += 1) {
    const lay = layers[li]!;
    const prim = PRIM_INDEX[lay.prim]!;
    const axis = PRIM_AXIS[lay.prim];
    const flat = axis === "flat";
    const n = lay.parts;
    const m = lay.reach ? reachM : 1;
    const lx = lay.reach ? x : ax;
    const lz = lay.reach ? z : az;
    const full = lay.spread >= 6.2;
    const repeats = lay.loop > 0 && !reducedMotion;
    const spin = reducedMotion ? 0 : lay.spin;
    const flicker = reducedMotion ? 0 : lay.flicker;
    const grow = lay.grow > 0 ? clamp01(age / lay.grow) : 1;
    const growEase = 1 - (1 - grow) * (1 - grow);
    const baseRgb =
      lay.tint === "smoke"
        ? SMOKE_RGB
        : lay.tint === "dark"
          ? DARK_RGB
          : lay.tint === "steel"
            ? STEEL_RGB
            : glowRgb !== null
              ? glowRgb
              : lay.tint === "accent"
                ? RGB_ACCENT[colourIdx]!
                : RGB_PRIMARY[colourIdx]!;
    for (let k = 0; k < n; k += 1) {
      const off = n > 1 && !repeats ? (lay.stagger * k) / n : 0;
      if (t < off) continue;
      let lt = clamp01((t - off) / (1 - off));
      const frac = n > 1 ? k / (n - 1) : 0;
      if (repeats) {
        const x = age / lay.loop + k / n;
        lt = x - Math.floor(x);
      }
      const a =
        lay.angle0 +
        (n > 1 ? (full ? (lay.spread * k) / n : lay.spread * (frac - 0.5)) : 0) +
        spin * age;
      const ang = heading + a;
      const r = (lay.r0 + (lay.r1 - lay.r0) * lt) * m;
      const along = lay.along * m * frac * (travel ? -1 : 1);
      const dirX = Math.sin(ang);
      const dirZ = Math.cos(ang);
      const px = lx + (flat ? 0 : dirX * r) + hx * along;
      const pz = lz + (flat ? 0 : dirZ * r) + hz * along;
      const secs = repeats ? lt * lay.loop : lt * life;
      let py =
        ground +
        lay.y0 +
        (k % 2 === 1 ? lay.yAlt : 0) +
        lay.rise * lt -
        0.5 * lay.gravity * secs * secs;
      if (py < ground + 0.04) py = ground + 0.04;
      // A part fades by shrinking and by opacity; a repeating part fades in and out.
      let fade = repeats
        ? Math.pow(Math.sin(Math.PI * lt), lay.fadePow)
        : ph === PHASE_LINGER
          ? Math.min(1, (1 - lt) * 4)
          : Math.pow(1 - lt, lay.fadePow);
      if (fade < 0) fade = 0;
      const hold = flat ? Math.min(1, fade * 4) : fade;
      const wob = flicker > 0 ? 1 + flicker * 0.22 * Math.sin(age * 37 + k * 2.1 + e * 1.3) : 1;
      const sz = (lay.size0 + (lay.size1 - lay.size0) * lt) * size * hold * growEase * wob;
      let sx = sz;
      let sy = sz;
      let sw = sz;
      // A ring's band inner radius over its outer rides in the flicker slot (the ring shader reads it).
      let fxW = axis === "sprite" ? spriteCode(lay) : flicker;
      if (flat) {
        // A reach layer's radius is true metres and every part spans it (R-25.12).
        const rr = lay.reach
          ? Math.max(r * hold * growEase, 0.02) * scale * flash
          : Math.max(r * (1 - 0.18 * k) * hold * growEase, 0.02) * size;
        sx = rr;
        sy = 1;
        sw = rr;
        if (prim === RING_PRIM) {
          const inner = lay.band > 0 ? 1 - lay.band / rr : RING_INNER;
          fxW = inner < RING_INNER ? RING_INNER : inner > 0.98 ? 0.98 : inner;
        }
      } else if (axis === "length") {
        sx = sy = sz;
        sw = sz * lay.aspect;
      } else if (axis === "height") sy = sz * lay.aspect;
      else if (axis === "sprite") sy = sz * lay.aspect;
      const rgb =
        lay.accentEvery > 0 && k % lay.accentEvery === lay.accentEvery - 1
          ? (glowRgb ?? RGB_ACCENT[colourIdx]!)
          : baseRgb;
      putPart(
        mats,
        cols,
        fxs,
        counts,
        prim,
        px,
        py,
        pz,
        ang + lay.face,
        lay.pitch,
        sx,
        sy,
        sw,
        rgb,
        lay.alpha * Math.min(1, fade * 2.5) * flash,
        age,
        axis === "sprite" ? ang : k * 1.7 + e * 0.61,
        fxW,
      );
    }
  }
}

const WISP_RGB = rgbOf(VFX_COLOURS.arcane.primary);
const WISP_HALO_RGB = rgbOf(VFX_COLOURS.arcane.accent);
const GLOW_PRIM = PRIM_INDEX["glow"]!;

/**
 * R-24.6, R-24.15 — append every live wisp to the orb primitive's buffers (`counts[0]`): a wisp
 * arcs from its start to `(px, py, pz)` with `1 + tier` trail orbs behind it, pulses in size, and
 * carries a soft halo drawn by the glow primitive. Returns nothing; the counts grow. Under
 * `reducedMotion` the pulse is off; the trail and halo stay.
 */
export function layoutWisps(
  wisps: WispPool,
  px: number,
  py: number,
  pz: number,
  mats: readonly Float32Array[],
  cols: readonly Float32Array[],
  fxs: readonly Float32Array[],
  counts: Int32Array,
  reducedMotion: boolean = false,
): void {
  const buf = mats[0]!;
  const col = cols[0]!;
  const fx = fxs[0]!;
  const glowBuf = mats[GLOW_PRIM]!;
  const glowCol = cols[GLOW_PRIM]!;
  const glowFx = fxs[GLOW_PRIM]!;
  for (let w = 0; w < wisps.live; w += 1) {
    const tier = wisps.tier[w]!;
    const orbs = 1 + (tier + 1 < WISP_TRAIL_ORBS ? tier + 1 : WISP_TRAIL_ORBS);
    const pulse = reducedMotion
      ? 1
      : 1 + WISP_PULSE_AMP * Math.sin(2 * Math.PI * WISP_PULSE_HZ * wisps.age[w]! + w * 1.7);
    for (let k = 0; k < orbs; k += 1) {
      const t = clamp01(wisps.age[w]! / ESSENCE_WISP_FLIGHT_S - k * 0.07);
      const along = k === 0 ? 1 : 0.6 - k * 0.12;
      const size = WISP_SIZE_M[tier]! * along * pulse;
      const x = wisps.x[w]! + (px - wisps.x[w]!) * t;
      const y = py + 0.4 + (1 - 0.4) * t + WISP_ARC_M * 4 * t * (1 - t);
      const z = wisps.z[w]! + (pz - wisps.z[w]!) * t;
      const i = counts[0]!;
      if (i * MATRIX_FLOATS + MATRIX_FLOATS > buf.length) return;
      writeBall(buf, col, fx, i, x, y, z, size, WISP_RGB, wisps.age[w]!, k);
      counts[0] = i + 1;
      if (k !== 0) continue;
      const g = counts[GLOW_PRIM]!;
      if (g * MATRIX_FLOATS + MATRIX_FLOATS > glowBuf.length) continue;
      writeBall(
        glowBuf,
        glowCol,
        glowFx,
        g,
        x,
        y,
        z,
        size * WISP_HALO_SCALE,
        WISP_HALO_RGB,
        wisps.age[w]!,
        0,
      );
      glowFx[g * FX_FLOATS] = 0.55;
      counts[GLOW_PRIM] = g + 1;
    }
  }
}

/** One uniformly scaled ball at `(x, y, z)` in row `i` of a primitive's buffers. */
function writeBall(
  buf: Float32Array,
  col: Float32Array,
  fx: Float32Array,
  i: number,
  x: number,
  y: number,
  z: number,
  size: number,
  rgb: readonly number[],
  age: number,
  seed: number,
): void {
  const o = i * MATRIX_FLOATS;
  buf.fill(0, o, o + MATRIX_FLOATS);
  buf[o] = size;
  buf[o + 5] = size;
  buf[o + 10] = size;
  buf[o + 12] = x;
  buf[o + 13] = y;
  buf[o + 14] = z;
  buf[o + 15] = 1;
  const co = i * RGB_FLOATS;
  col[co] = rgb[0]!;
  col[co + 1] = rgb[1]!;
  col[co + 2] = rgb[2]!;
  const fo = i * FX_FLOATS;
  fx[fo] = 1;
  fx[fo + 1] = age;
  fx[fo + 2] = seed;
  fx[fo + 3] = 0;
}
