/**
 * The follow camera never dips under a hill (terrain maps): the eye is pulled in along its ray
 * where the heightfield would cover it. The control rig, with no terrain, puts the eye inside it.
 */
import { describe, expect, it } from "vitest";
import { sampleTerrain, type TerrainGrid } from "@/core/math";
import { createCameraRig } from "@/render/scene/camera-rig";

const dt = 1 / 60;

/** A 4 m high wall of ground across z ≤ -2 (the camera looks toward -z, so the eye sits at +z or -z). */
function hill(): TerrainGrid {
  const cols = 41;
  const heights = new Float32Array(cols * cols);
  for (let row = 0; row < cols; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const z = -20 + row;
      const x = -20 + col;
      // Both sides of the player rise steeply so the eye is under ground on either facing.
      heights[row * cols + col] = Math.abs(z) > 2 ? Math.min(12, (Math.abs(z) - 2) * 1.5) : 0;
      void x;
    }
  }
  return { cellM: 1, cols, originX: -20, originZ: -20, heights };
}

function settled(terrain: TerrainGrid | null) {
  const rig = createCameraRig({ lookAheadM: 0 });
  rig.setColliders(new Float64Array(0), 0, 0);
  rig.setTerrain(terrain);
  for (let i = 0; i < 240; i += 1) rig.update(dt, 0, 0, 0, 0, 0.05);
  return rig.pose;
}

describe("camera over terrain", () => {
  it("keeps the eye above the heightfield; without terrain it would be under it", () => {
    const grid = hill();
    const free = settled(null);
    const under = sampleTerrain(grid, free.eyeX, free.eyeZ);
    expect(free.eyeY, "control: the unclamped eye is under the hill").toBeLessThan(under);

    const held = settled(grid);
    const ground = sampleTerrain(grid, held.eyeX, held.eyeZ);
    expect(held.eyeY).toBeGreaterThanOrEqual(ground);
    expect(held.distance).toBeLessThan(free.distance);
  });
});
