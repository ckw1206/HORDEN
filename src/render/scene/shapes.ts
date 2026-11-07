/**
 * `render/scene/shapes` — the unit placeholder geometry the registry names (`09` §10.2,
 * `16` §5.3). L4. Each builder returns a geometry that fits the box `[−0.5, 0.5]³`, centred,
 * so a visual's drawn extent is exactly its `VisualSpec` size. `+Z` is forward (`09` §11.3);
 * the prism's apex points that way so the player's facing reads.
 */

import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  OctahedronGeometry,
  SphereGeometry,
  type BufferGeometry,
} from "three";
import type { ShapeKey } from "./visuals";

/** Width of an equilateral triangle with circumradius 0.5: `2 · 0.5 · sin 60°`. */
const TRIANGLE_WIDTH = Math.sqrt(3) / 2;

/** Depth of that triangle from base to apex for circumradius 0.5. */
const TRIANGLE_DEPTH = 0.75;

/** A triangular prism whose apex points +Z, scaled to fill the unit box. */
function buildPrism(): BufferGeometry {
  // A three-sided cylinder has a vertex at +Z. Its footprint spans z ∈ [−0.25, 0.5].
  const geometry = new CylinderGeometry(0.5, 0.5, 1, 3);
  geometry.translate(0, 0, -0.125);
  geometry.scale(1 / TRIANGLE_WIDTH, 1, 1 / TRIANGLE_DEPTH);
  return geometry;
}

/** One builder per shape; the `Record` type makes a missing shape a compile error. */
export const SHAPE_BUILDERS: Readonly<Record<ShapeKey, () => BufferGeometry>> = {
  sphere: () => new SphereGeometry(0.5, 12, 8),
  box: () => new BoxGeometry(1, 1, 1),
  cylinder: () => new CylinderGeometry(0.5, 0.5, 1, 10),
  cone: () => new ConeGeometry(0.5, 1, 10),
  prism: buildPrism,
  octahedron: () => new OctahedronGeometry(0.5, 0),
  icosahedron: () => new IcosahedronGeometry(0.5, 1),
};

/** Build the geometry for `shape`. The caller owns it and disposes it. */
export function buildShape(shape: ShapeKey): BufferGeometry {
  return SHAPE_BUILDERS[shape]();
}
