#!/usr/bin/env node
/**
 * Bakes the checked-in heightfield data of the bigger maps (docs/design/24-terrain-maps.md).
 * Run `node tools/gen-terrain.mjs` and commit the result: the game never generates terrain at
 * runtime. Output: one `terrain-*.ts` per region, a base-36 digit per grid point (0.25 m each).
 */
import { readFileSync, writeFileSync } from "node:fs";

/** The footprints of a ring file's solids (rock / boulder / ridge / blocking calls), as rects. */
function footprints(file) {
  const text = readFileSync(file, "utf8");
  const out = [];
  const num = "(-?\\d+(?:\\.\\d+)?)";
  for (const m of text.matchAll(new RegExp(`(?:rock|boulder)\\("[^"]+",\\s*${num},\\s*${num}`, "g"))) {
    const x = Number(m[1]), z = Number(m[2]);
    out.push({ minX: x - 3, maxX: x + 3, minZ: z - 3, maxZ: z + 3 });
  }
  for (const m of text.matchAll(new RegExp(`(?:ridge|blocking)\\("[^"]+",\\s*${num},\\s*${num},\\s*${num},\\s*${num}`, "g"))) {
    out.push({ minX: Number(m[1]), maxX: Number(m[2]), minZ: Number(m[3]), maxZ: Number(m[4]) });
  }
  return out;
}

const COLS = 121;
const CELL = 2;
const ORIGIN = -120;

function hash(ix, iz, seed) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const smooth = (t) => t * t * (3 - 2 * t);
function vnoise(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = smooth(x - ix), fz = smooth(z - iz);
  const a = hash(ix, iz, seed), b = hash(ix + 1, iz, seed);
  const c = hash(ix, iz + 1, seed), d = hash(ix + 1, iz + 1, seed);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** One heightfield per map: the props are shared by a map's regions, so the ground must be too. */
const REGIONS = [
  {
    file: "src/content/maps/verdant_wilds/terrain.ts",
    ring: "src/content/maps/verdant_wilds/ring.ts",
    name: "TERRAIN_VERDANT_WILDS",
    seed: 11,
    flat: 66,
    ramp: 26,
    amp: 7,
    // The deep ponds of both main regions (see ring.ts).
    ponds: [
      { minX: -96, maxX: -80, minZ: 56, maxZ: 68 },
      { minX: 76, maxX: 94, minZ: -74, maxZ: -62 },
      { minX: -74, maxX: -64, minZ: -96, maxZ: -86 },
      { minX: 70, maxX: 84, minZ: 70, maxZ: 80 },
      { minX: -100, maxX: -86, minZ: -50, maxZ: -38 },
      { minX: 84, maxX: 98, minZ: 50, maxZ: 62 },
      { minX: -20, maxX: -8, minZ: 90, maxZ: 100 },
    ],
  },
  {
    file: "src/content/maps/ashen_highlands/terrain.ts",
    ring: "src/content/maps/ashen_highlands/ring.ts",
    name: "TERRAIN_ASHEN_HIGHLANDS",
    seed: 47,
    flat: 64,
    ramp: 22,
    amp: 7.5,
    ponds: [],
  },
];

for (const r of REGIONS) {
  const solids = footprints(r.ring);
  let out = "";
  for (let row = 0; row < COLS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      const x = ORIGIN + col * CELL;
      const z = ORIGIN + row * CELL;
      const d = Math.max(Math.abs(x), Math.abs(z));
      const ring = smooth(clamp01((d - r.flat) / r.ramp));
      const n = vnoise(x / 46, z / 46, r.seed) * 0.75 + vnoise(x / 24, z / 24, r.seed + 1) * 0.25;
      let h = clamp01((n - 0.12) / 0.5) * r.amp * ring;
      for (const p of r.ponds) {
        const dx = Math.max(p.minX - x, 0, x - p.maxX);
        const dz = Math.max(p.minZ - z, 0, z - p.maxZ);
        h *= smooth(clamp01((Math.hypot(dx, dz) - 3) / 22));
      }
      for (const p of solids) {
        const dx = Math.max(p.minX - x, 0, x - p.maxX);
        const dz = Math.max(p.minZ - z, 0, z - p.maxZ);
        h *= smooth(clamp01((Math.hypot(dx, dz) - 1) / 18));
      }
      out += Math.min(35, Math.max(0, Math.round(h / 0.25))).toString(36);
    }
  }
  const ts = `/** Baked by \`node tools/gen-terrain.mjs\` — do not edit by hand. */\nimport type { TerrainDef } from "@/core/math";\n\nexport const ${r.name}: TerrainDef = {\n  cellM: ${CELL},\n  cols: ${COLS},\n  originX: ${ORIGIN},\n  originZ: ${ORIGIN},\n  levels:\n${Array.from({ length: COLS }, (_, i) => `    "${out.slice(i * COLS, (i + 1) * COLS)}"`).join(" +\n")},\n};\n`;
  writeFileSync(r.file, ts);
  console.log(r.file, out.length);
}

// --- Rootheart Sanctum (the 90 m boss arena): a bowl, flat in the middle, hills toward the corners. ---
{
  const file = "src/content/maps/verdant_wilds/region-rootheart-sanctum.ts";
  const text = readFileSync(file, "utf8");
  const num = "(-?\\d+(?:\\.\\d+)?)";
  const rects = [];
  for (const m of text.matchAll(
    new RegExp(`aabb: \\{ minX: ${num}, maxX: ${num}, minY: [^,]+, maxY: [^,]+, minZ: ${num}, maxZ: ${num} \\}`, "g"),
  )) {
    rects.push({ minX: Number(m[1]), maxX: Number(m[2]), minZ: Number(m[3]), maxZ: Number(m[4]) });
  }
  // The keep-in and trigger volumes are not solids.
  const solids = rects.filter((p) => p.maxX - p.minX < 80);
  // The start and the rim spawn anchors stay level.
  const points = [
    [-36, 0],
    [-15, -38],
    [15, 38],
    [-38, 0],
    [38, 0],
  ];
  const cols = 47;
  const origin = -46;
  let out = "";
  for (let row = 0; row < cols; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const x = origin + col * CELL;
      const z = origin + row * CELL;
      const r = Math.hypot(x, z);
      const ring = smooth(clamp01((r - 30) / 30));
      const n = vnoise(x / 22 + 40, z / 22 + 40, 71) * 0.7 + vnoise(x / 11, z / 11, 72) * 0.3;
      let h = (0.4 + 0.6 * clamp01((n - 0.15) / 0.6)) * 6.5 * ring;
      for (const p of solids) {
        const dx = Math.max(p.minX - x, 0, x - p.maxX);
        const dz = Math.max(p.minZ - z, 0, z - p.maxZ);
        h *= smooth(clamp01((Math.hypot(dx, dz) - 1) / 8));
      }
      for (const [px, pz] of points) {
        h *= smooth(clamp01((Math.hypot(x - px, z - pz) - 3) / 8));
      }
      out += Math.min(35, Math.max(0, Math.round(h / 0.25))).toString(36);
    }
  }
  const ts = `/** Baked by \`node tools/gen-terrain.mjs\` — do not edit by hand. */\nimport type { TerrainDef } from "@/core/math";\n\nexport const TERRAIN_ROOTHEART_SANCTUM: TerrainDef = {\n  cellM: ${CELL},\n  cols: ${cols},\n  originX: ${origin},\n  originZ: ${origin},\n  levels:\n${Array.from({ length: cols }, (_, i) => `    "${out.slice(i * cols, (i + 1) * cols)}"`).join(" +\n")},\n};\n`;
  writeFileSync("src/content/maps/verdant_wilds/terrain-sanctum.ts", ts);
  console.log("sanctum", out.length, solids.length);
}
