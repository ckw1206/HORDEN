#!/usr/bin/env node
/**
 * Draw the skill-effect flipbook atlas (`01` R-32.1): eight sequences of eight frames, each a
 * greyscale coverage image, packed 8 x 8 into one 2048 x 2048 PNG of 256 px cells with a 2 px
 * transparent gutter inside each cell (so mip levels do not bleed one frame into the next).
 *
 * The sequences are drawn here from hashed value noise and simple shapes, so they are original
 * work with no third-party source. Output is deterministic: running it gives the same header and
 * scanlines on every platform; the deflate stream may differ between zlib builds.
 *
 *   node tools/vfx/pack-flipbook.mjs [out.png]
 *
 * Default output: src/render/effects/assets/flipbook/flipbook.png. Rows, top to bottom: smoke,
 * flame, explosion, spark, magic, slash, pulse, glint (`render/effects/shapes` names them).
 * No dependencies: the PNG is written by hand with node's zlib.
 */
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const CELL = 256;
const PAD = 2;
const COLS = 8;
const ROWS = 8;
const FRAMES = 8;
const SIZE = CELL * COLS;

/** Integer hash to [0, 1). */
function hash(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const smooth = (t) => t * t * (3 - 2 * t);
/** Value noise, smooth, in [0, 1). */
function noise(x, y, s) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = smooth(x - xi);
  const fy = smooth(y - yi);
  const a = hash(xi, yi, s);
  const b = hash(xi + 1, yi, s);
  const c = hash(xi, yi + 1, s);
  const d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
function fbm(x, y, s) {
  return 0.5 * noise(x, y, s) + 0.3 * noise(x * 2.1, y * 2.1, s + 1) + 0.2 * noise(x * 4.3, y * 4.3, s + 2);
}
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sstep = (a, b, v) => smooth(clamp01((v - a) / (b - a)));

/** Each sequence maps (u, v in [-1, 1], t in [0, 1]) to coverage in [0, 1]. */
const SEQUENCES = [
  // smoke: a billowing puff that grows, breaks up and thins out
  (u, v, t) => {
    const r = Math.hypot(u, v);
    const body = 0.35 + 0.5 * Math.sqrt(t);
    const n = fbm(u * 2.4 + t * 0.8, v * 2.4 - t * 1.1, 3);
    const puff = 1 - sstep(body * 0.35, body + 0.2, r);
    return clamp01(puff * (n * 1.6 - 0.25) * (1 - t * 0.7) * 1.4);
  },
  // flame: a flickering teardrop licking upward
  (u, v, t) => {
    const y = (1 - (v + 1) / 2);
    const sway = (fbm(y * 3, t * 4, 5) - 0.5) * 0.5 * y;
    const w = (1 - y) ** 0.7 * 0.55 * (0.6 + 0.4 * Math.sin(t * 25 + y * 6));
    const d = Math.abs(u - sway) / Math.max(w, 0.02);
    const lick = fbm(u * 3, y * 4 - t * 5, 8);
    return clamp01((1 - sstep(0.4, 1.0, d + (1 - lick) * 0.35)) * sstep(0, 0.12, 1 - y) * sstep(1.0, 0.55, y + 0.1));
  },
  // explosion: a hot core and an expanding, breaking shockwave
  (u, v, t) => {
    const r = Math.hypot(u, v);
    const core = (1 - sstep(0, 0.45 + 0.2 * t, r)) * (1 - t) ** 1.5;
    const front = 0.2 + 0.75 * Math.sqrt(t);
    const n = fbm(u * 3, v * 3, 11 + Math.floor(t * 3));
    const ring = (1 - sstep(0, 0.18, Math.abs(r - front))) * (0.5 + n) * (1 - t * 0.8);
    return clamp01(core * 1.2 + ring);
  },
  // spark: rays that shoot out and thin to nothing
  (u, v, t) => {
    const r = Math.hypot(u, v);
    const a = Math.atan2(v, u);
    const ray = 0.5 + 0.5 * Math.cos(a * 9 + hash(Math.floor((a + Math.PI) * 9 / 6.2832), 0, 2) * 6);
    const head = 0.15 + 0.8 * t;
    const along = sstep(head - 0.45, head, r) * (1 - sstep(head, head + 0.05, r));
    return clamp01(ray ** 28 * along * (1 - t * 0.6) * 1.6 + (1 - sstep(0, 0.18, r)) * (1 - t));
  },
  // magic: a rotating runic ring with orbiting beads
  (u, v, t) => {
    const r = Math.hypot(u, v);
    const a = Math.atan2(v, u) + t * 4;
    const ring = 1 - sstep(0, 0.07, Math.abs(r - 0.7));
    const dashes = 0.5 + 0.5 * Math.cos(a * 6);
    const inner = 1 - sstep(0, 0.05, Math.abs(r - 0.45 - 0.05 * Math.sin(t * 6.28)));
    const bead = 1 - sstep(0, 0.12, Math.hypot(u - 0.7 * Math.cos(a * 2), v - 0.7 * Math.sin(a * 2)));
    return clamp01(ring * dashes + inner * 0.6 + bead) * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.15)));
  },
  // slash: a tapered arc that sweeps through and fades
  (u, v, t) => {
    const r = Math.hypot(u, v);
    const a = Math.atan2(v, u);
    const lead = -1.2 + 2.6 * t;
    const behind = lead - a;
    const arc = sstep(0, 0.12, behind) * (1 - sstep(0.4, 1.7, behind));
    const band = 1 - sstep(0, 0.16, Math.abs(r - 0.7 + 0.12 * (1 - Math.min(1, behind))));
    return clamp01(arc * band * (1 - t * 0.5) * 1.4);
  },
  // pulse: one thin ring expanding and thinning
  (u, v, t) => {
    const r = Math.hypot(u, v);
    const front = 0.12 + 0.82 * t;
    return clamp01((1 - sstep(0, 0.08 * (1.2 - t), Math.abs(r - front))) * (1 - t * t));
  },
  // glint: a four-point star that blooms and twinkles out
  (u, v, t) => {
    const x = Math.abs(u);
    const y = Math.abs(v);
    const s = Math.sin(Math.PI * Math.min(1, t * 1.1));
    const arm = (1 - sstep(0, 0.07 + 0.05 * s, Math.min(x, y))) * (1 - sstep(0, 0.2 + 0.75 * s, Math.max(x, y)));
    const halo = 1 - sstep(0, 0.35 * s, Math.hypot(u, v));
    return clamp01(arm * s * 1.4 + halo * s * 0.8);
  },
];

const pixels = new Uint8Array(SIZE * SIZE);
const inner = CELL - 2 * PAD;
for (let row = 0; row < ROWS; row += 1) {
  const seq = SEQUENCES[row];
  if (seq === undefined) continue;
  for (let f = 0; f < FRAMES; f += 1) {
    const t = f / (FRAMES - 1);
    const ox = f * CELL + PAD;
    const oy = row * CELL + PAD;
    for (let y = 0; y < inner; y += 1) {
      for (let x = 0; x < inner; x += 1) {
        const u = ((x + 0.5) / inner) * 2 - 1;
        const v = ((y + 0.5) / inner) * 2 - 1;
        // Fade to nothing at the rim of the inner square, so a frame never touches its gutter.
        const edge = Math.min(1, 6 * (1 - Math.max(Math.abs(u), Math.abs(v))));
        pixels[(oy + y) * SIZE + ox + x] = Math.round(255 * clamp01(seq(u, v, t)) * edge);
      }
    }
  }
}

/** One PNG chunk. */
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < 8 + data.length; i += 1) {
    crc ^= out[i];
    for (let k = 0; k < 8; k += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 8 + data.length);
  return out;
}
const header = Buffer.alloc(13);
header.writeUInt32BE(SIZE, 0);
header.writeUInt32BE(SIZE, 4);
header[8] = 8; // bit depth
header[9] = 0; // greyscale
const raw = Buffer.alloc(SIZE * (SIZE + 1));
for (let y = 0; y < SIZE; y += 1) {
  raw[y * (SIZE + 1)] = 0;
  Buffer.from(pixels.buffer, y * SIZE, SIZE).copy(raw, y * (SIZE + 1) + 1);
}
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", header),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);
const out =
  process.argv[2] ??
  resolve(dirname(fileURLToPath(import.meta.url)), "../../src/render/effects/assets/flipbook/flipbook.png");
writeFileSync(out, png);
console.log(`${out}: ${png.length} bytes`);
