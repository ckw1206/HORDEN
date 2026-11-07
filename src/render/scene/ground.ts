/**
 * `render/scene/ground` — the grassy field (`09` §10.9). L4. One static plane whose vertex
 * colours form a patchwork of the region's three ground tokens, a pure function of world
 * position (a lattice hash, never a random draw). A `path_sand` band marks the arena edge.
 * Region 1 uses the `grass_*` tokens.
 */

import { Float32BufferAttribute, Mesh, PlaneGeometry, type MeshToonMaterial } from "three";
import { PALETTE_LINEAR, hash01, type LinearRgb } from "@/render/models";
import { ARENA_HALF_EXTENT_M, GROUND_CONFIG } from "./scene-config";

/** The three ground tokens, dark to light, as linear colours. */
const PATCH_COLORS: readonly LinearRgb[] = [
  PALETTE_LINEAR.grass_dark,
  PALETTE_LINEAR.grass_mid,
  PALETTE_LINEAR.grass_light,
];

/** Lattice hash in `[0, 1)`; a function of the two integers only. */
function latticeHash(ix: number, iz: number): number {
  return hash01(Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663));
}

/** Smooth value noise in `[0, 1)` at world `(x, z)`: lattice hashes blended by a smoothstep. */
export function patchNoise(x: number, z: number): number {
  const gx = x / GROUND_CONFIG.patchM;
  const gz = z / GROUND_CONFIG.patchM;
  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const fx = gx - ix;
  const fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = latticeHash(ix, iz);
  const b = latticeHash(ix + 1, iz);
  const c = latticeHash(ix, iz + 1);
  const d = latticeHash(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

/** The ground colour at world `(x, z)`: a patch token, or sand at the arena edge. */
export function groundColorAt(x: number, z: number): LinearRgb {
  const edge = Math.max(Math.abs(x), Math.abs(z)) - ARENA_HALF_EXTENT_M;
  if (edge > 0 && edge < GROUND_CONFIG.edgeBandM) return PALETTE_LINEAR.path_sand;
  const n = patchNoise(x, z);
  const band = n < 0.38 ? 0 : n < 0.68 ? 1 : 2;
  return PATCH_COLORS[band]!;
}

/** Build the ground plane's geometry, centred on the origin. The caller disposes it. */
export function buildGroundGeometry(): PlaneGeometry {
  const size = GROUND_CONFIG.cells * GROUND_CONFIG.cellM;
  const geometry = new PlaneGeometry(size, size, GROUND_CONFIG.cells, GROUND_CONFIG.cells);
  geometry.rotateX(-Math.PI / 2);
  geometry.deleteAttribute("uv");
  const position = geometry.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) {
    const [r, g, b] = groundColorAt(position.getX(i), position.getZ(i));
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return geometry;
}

/** The ground mesh over `geometry`, drawn with the shared toon material. */
export function createGround(geometry: PlaneGeometry, material: MeshToonMaterial): Mesh {
  const ground = new Mesh(geometry, material);
  ground.frustumCulled = false;
  return ground;
}
