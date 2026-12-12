/**
 * `render/world/water` — the region's ponds and shallows (`docs/design/24-terrain-maps.md`). L4.
 * Every water body of a region is a flat quad merged into one geometry (one draw call), coloured
 * by vertex: a pale shallow margin and a darker deep core under the shared toon body material, so
 * it keeps the Inked Storybook look with no reflection or transparency.
 */

import { BufferGeometry, Float32BufferAttribute } from "three";
import type { WaterDef } from "@/content/maps/verdant_wilds";
import { PALETTE_LINEAR } from "@/render/models";

/** Deep water is the palette's `water` token scaled by this; shallow blends it toward `aqua_pale`. */
const DEEP_VALUE = 0.55;
const SHALLOW_BLEND = 0.4;

const deepRgb = PALETTE_LINEAR.water.map((c) => c * DEEP_VALUE) as readonly number[];
const shallowRgb = PALETTE_LINEAR.water.map(
  (c, i) => c + (PALETTE_LINEAR.aqua_pale[i]! - c) * SHALLOW_BLEND,
) as readonly number[];

/** Build one geometry for `water`, or `null` when the region has none. The caller disposes it. */
export function buildWaterGeometry(water: readonly WaterDef[] | undefined): BufferGeometry | null {
  if (water === undefined || water.length === 0) return null;
  const position = new Float32Array(water.length * 12);
  const normal = new Float32Array(water.length * 12);
  const color = new Float32Array(water.length * 12);
  const index = new Uint32Array(water.length * 6);
  water.forEach((w, i) => {
    const rgb = w.deep ? deepRgb : shallowRgb;
    const corners = [
      [w.minX, w.minZ],
      [w.maxX, w.minZ],
      [w.maxX, w.maxZ],
      [w.minX, w.maxZ],
    ] as const;
    corners.forEach(([x, z], c) => {
      const o = i * 12 + c * 3;
      position[o] = x;
      position[o + 1] = w.levelM;
      position[o + 2] = z;
      normal[o + 1] = 1;
      color[o] = rgb[0]!;
      color[o + 1] = rgb[1]!;
      color[o + 2] = rgb[2]!;
    });
    const v = i * 4;
    index.set([v, v + 3, v + 2, v, v + 2, v + 1], i * 6);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normal, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(color, 3));
  geometry.setIndex(Array.from(index));
  return geometry;
}
