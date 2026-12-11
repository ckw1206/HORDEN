/**
 * `render/world/portal-beam` — the sky beam over the stage portal. A tall, open, additive shaft of
 * warm light so the portal can be found from across the arena. One mesh, one draw call, no light,
 * no texture: a vertical gradient (bright at the base, fading out in the sky) with two soft
 * scrolling bands. Its pulse reads the tick, so a replay shows the same beam. L4, built headless.
 */

import {
  AdditiveBlending,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  ShaderMaterial,
} from "three";
import { PALETTE_LINEAR } from "@/render/models";
import { PORTAL_BEAM_CONFIG } from "./config";

const VERTEX = /* glsl */ `
varying float vH;
varying vec2 vUv;
void main() {
  vH = position.y + 0.5;
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = /* glsl */ `
uniform vec3 uBase;
uniform vec3 uTip;
uniform float uTime;
uniform float uOpacity;
varying float vH;
varying vec2 vUv;
void main() {
  float fade = pow(1.0 - vH, 1.6) * smoothstep(0.0, 0.04, vH);
  float bands = 0.82 + 0.18 * sin(vH * 14.0 - uTime * 2.4 + vUv.x * 6.2831);
  vec3 col = mix(uBase, uTip, vH);
  gl_FragColor = vec4(col, fade * bands * uOpacity);
}`;

/** The beam: add `root` to the scene, call `update` each frame. */
export interface PortalBeam {
  readonly root: Group;
  readonly mesh: Mesh;
  /** Show the beam at `(x, y, z)` for `tick`, or hide it when `live` is false. Allocates nothing. */
  update(live: boolean, x: number, y: number, z: number, tick: number): void;
  dispose(): void;
}

/** Build the portal beam. */
export function createPortalBeam(): PortalBeam {
  const c = PORTAL_BEAM_CONFIG;
  const geometry = new CylinderGeometry(c.topRadiusM, c.baseRadiusM, 1, c.segments, 1, true);
  const [br, bg, bb] = PALETTE_LINEAR.orb_xp;
  const [tr, tg, tb] = PALETTE_LINEAR.sanctum_light;
  const material = new ShaderMaterial({
    uniforms: {
      uBase: { value: new Color(br, bg, bb) },
      uTip: { value: new Color(tr, tg, tb) },
      uTime: { value: 0 },
      uOpacity: { value: c.opacity },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.scale.set(1, c.heightM, 1);
  mesh.visible = false;
  const root = new Group();
  root.add(mesh);
  const time = material.uniforms.uTime as { value: number };
  const opacity = material.uniforms.uOpacity as { value: number };
  return {
    root,
    mesh,
    update(live, x, y, z, tick): void {
      mesh.visible = live;
      if (!live) return;
      mesh.position.set(x, y + c.heightM / 2, z);
      const t = tick / 60;
      time.value = t;
      opacity.value = c.opacity * (0.9 + 0.1 * Math.sin(t * 2.0));
    },
    dispose(): void {
      geometry.dispose();
      material.dispose();
    },
  };
}
