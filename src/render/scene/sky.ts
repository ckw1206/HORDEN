/**
 * `render/scene/sky` — the gradient sky dome (`09` §10.9). L4. One inside-out hemisphere whose
 * vertex colours run from `sky_horizon` at the horizon to `sky_top` overhead: no
 * texture, one draw call. The dome is the upper hemisphere, standing on the ground plane. It is drawn first with depth writes off and fog off, and the
 * renderer keeps it centred on the camera.
 */

import { BackSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, SphereGeometry } from "three";
import { PALETTE_LINEAR } from "@/render/models";
import { SKY_CONFIG } from "./scene-config";

/** The dome's mesh with the geometry and material it owns. */
export interface SkyDome {
  readonly mesh: Mesh;
  readonly geometry: SphereGeometry;
  readonly material: MeshBasicMaterial;
}

/** Build the dome. The caller disposes its geometry and material. */
export function createSky(): SkyDome {
  // Only the upper hemisphere: nothing looks up at a sky below the ground, and a full sphere
  // would fill every ground pixel with a sky pixel first.
  const geometry = new SphereGeometry(
    SKY_CONFIG.radiusM,
    SKY_CONFIG.segments,
    SKY_CONFIG.rings,
    0,
    Math.PI * 2,
    0,
    Math.PI / 2,
  );
  geometry.deleteAttribute("uv");
  geometry.deleteAttribute("normal");
  const position = geometry.getAttribute("position");
  const top = PALETTE_LINEAR.sky_top;
  const horizon = PALETTE_LINEAR.sky_horizon;
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) {
    const height = Math.min(1, Math.max(0, position.getY(i) / SKY_CONFIG.radiusM));
    // A square-root ease keeps the horizon colour wide and the blue overhead.
    const t = Math.sqrt(height);
    colors[i * 3] = horizon[0] + (top[0] - horizon[0]) * t;
    colors[i * 3 + 1] = horizon[1] + (top[1] - horizon[1]) * t;
    colors[i * 3 + 2] = horizon[2] + (top[2] - horizon[2]) * t;
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  const material = new MeshBasicMaterial({
    vertexColors: true,
    side: BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return { mesh, geometry, material };
}
