/**
 * `render/world/floor` — the region's ground plane. L4. One plane built once; a region
 * change rewrites its vertex colours in place. The colour is a patchwork of the region's three
 * ground tokens, a pure function of world position (`09` §10.9), with a `path_sand` band
 * round the region's bounds, where the wall stands.
 */

import { Float32BufferAttribute, PlaneGeometry } from "three";
import type { RegionDef } from "@/content/maps/verdant_wilds";
import { decodeTerrain, sampleTerrain } from "@/core/math";
import { PALETTE_LINEAR } from "@/render/models";
import { FLOOR_PATCH_THRESHOLDS, REGION_LOOKS } from "./config";

/** The floor plane's size and ground noise, supplied by the scene so there is one ground definition. */
export interface FloorStyle {
  /** Smooth noise in `[0, 1)` at world `(x, z)`. */
  readonly patchNoise: (x: number, z: number) => number;
  /** Grid cell edge, metres. */
  readonly cellM: number;
  /** Cells per side. */
  readonly cells: number;
  /** Width of the `path_sand` band outside the region's bounds, metres. */
  readonly edgeBandM: number;
}

/** Build the floor plane, centred on the origin, coloured for no region yet. The caller disposes it. */
export function buildFloorGeometry(style: FloorStyle): PlaneGeometry {
  const size = style.cells * style.cellM;
  const geometry = new PlaneGeometry(size, size, style.cells, style.cells);
  geometry.rotateX(-Math.PI / 2);
  geometry.deleteAttribute("uv");
  const count = geometry.getAttribute("position").count;
  geometry.setAttribute("color", new Float32BufferAttribute(new Float32Array(count * 3), 3));
  return geometry;
}

/** Rewrite `geometry`'s vertex colours for `region`'s ground tokens and bounds. Allocates nothing. */
export function paintFloor(geometry: PlaneGeometry, region: RegionDef, style: FloorStyle): void {
  const position = geometry.getAttribute("position");
  const color = geometry.getAttribute("color");
  const ground = REGION_LOOKS[region.id].ground;
  const palette = [
    PALETTE_LINEAR[ground.dark],
    PALETTE_LINEAR[ground.mid],
    PALETTE_LINEAR[ground.light],
  ] as const;
  const sand = PALETTE_LINEAR.path_sand;
  const b = region.bounds;
  const terrain = region.terrain === undefined ? null : decodeTerrain(region.terrain);
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const height = terrain === null ? 0 : sampleTerrain(terrain, x, z);
    position.setY(i, height);
    const outside = Math.max(b.minX - x, x - b.maxX, b.minZ - z, z - b.maxZ);
    let rgb = sand;
    if (!(outside > 0 && outside < style.edgeBandM)) {
      const n = style.patchNoise(x, z);
      const band = n < FLOOR_PATCH_THRESHOLDS[0] ? 0 : n < FLOOR_PATCH_THRESHOLDS[1] ? 1 : 2;
      rgb = palette[band];
    }
    color.setXYZ(i, rgb[0], rgb[1], rgb[2]);
  }
  position.needsUpdate = true;
  color.needsUpdate = true;
  geometry.computeVertexNormals();
}
