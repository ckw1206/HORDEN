/**
 * `render/world/gate-portals` — the portals at Vigil of Solenne's lane gates, where monsters come
 * in (D-706). L4, built headless.
 *
 * One portal stands on each gate, wider than any boss, and all four share three instanced draws,
 * every one an additive shader on the 3-stop Rim / Body / Hot Core ramp of the skill VFX, with HDR
 * hot cores for the bloom and no light or texture:
 * - **Rings** (core): a flat disc of a hot centre and four thin rings rippling outward.
 * - **Pillars** (shell): four soft vertical streaks per gate, turned to the camera about their own
 *   axis, faded at every edge so no quad edge shows.
 * - **Motes** (environment): small diamonds rising and turning over the disc; the LOW tier keeps
 *   `VFX_LOW_PARTICLE_FRAC` of them.
 * Each instance carries its lane, and a per-lane brightness lights the gates of the lanes that are
 * open. Motion is a function of the tick alone, so a replay shows the same portals; `update`
 * allocates nothing and writes the instance matrices only when the gates move.
 */

import {
  AdditiveBlending,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  ShaderMaterial,
  Vector4,
  type BufferGeometry,
} from "three";
import type { DefenseRenderView } from "@/core/contracts";
import { GATE_DX, GATE_DZ, LANE_COUNT } from "@/content/defense";
import { TICKS_PER_SECOND } from "@/core/time";
import { PALETTE_LINEAR, type PaletteToken } from "@/render/models";
import { VFX_LOW_PARTICLE_FRAC } from "@/render/effects";

/** The disc's radius, metres: wider than the largest boss (`R-12`, capsule radius 2 m). */
export const GATE_PORTAL_RADIUS_M = 4.5;
/** The tallest pillar, metres. */
const PILLAR_H_M = 8;
const PILLAR_W_M = 1.5;
/** Per gate: `[angle (rad), distance (of the radius), height (of PILLAR_H_M), tint (0 cyan, 1 mint)]`. */
const PILLARS: readonly (readonly [number, number, number, number])[] = [
  [Math.PI * 0.95, 0.62, 1, 0],
  [Math.PI * 0.05, 0.6, 0.92, 1],
  [Math.PI * 0.62, 0.3, 0.58, 0],
  [Math.PI * 1.45, 0.42, 0.45, 1],
];
/** Motes per gate on HIGH. */
export const GATE_MOTES = 20;
const MOTE_W_M = 0.3;
const MOTE_H_M = 0.45;
/** How high a mote rises before it fades, metres. */
const MOTE_RISE_M = 6;
/** The hot core's gain over the white it is drawn in: past 1, so the bloom picks it up. */
const HOT_GAIN = 2.4;

function colour(token: PaletteToken, gain = 1): Color {
  const [r, g, b] = PALETTE_LINEAR[token];
  return new Color(r * gain, g * gain, b * gain);
}

/** A small integer hash to [0, 1): the same on every machine. */
function unit(a: number, b: number): number {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const RAMP = /* glsl */ `
uniform vec3 uRim; uniform vec3 uMint; uniform vec3 uBody; uniform vec3 uCore;
uniform vec4 uLane; uniform float uTime;
vec3 ramp(float k, float mint) {
  vec3 rim = mix(uRim, uMint, mint);
  return k < 0.5 ? mix(rim, uBody, k * 2.0) : mix(uBody, uCore, k * 2.0 - 1.0);
}`;

const RING_VERT = /* glsl */ `
attribute float aLane;
uniform vec4 uLane;
varying vec2 vUv; varying float vA;
void main() {
  vUv = uv;
  vA = uLane[int(aLane)];
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;

const RING_FRAG = /* glsl */ `
${RAMP}
varying vec2 vUv; varying float vA;
float ring(float r, float at, float w) { return smoothstep(w, 0.0, abs(r - at)); }
void main() {
  float r = length(vUv - 0.5) * 2.0;
  if (r > 1.0) discard;
  float wave = 0.015 * sin(uTime * 2.4 - r * 9.0);
  float rings = ring(r, 0.48 + wave, 0.016) + ring(r, 0.64 + wave, 0.014)
    + ring(r, 0.80 + wave, 0.012) + 0.8 * ring(r, 0.94 + wave, 0.01);
  float core = smoothstep(0.38, 0.05, r);
  float glow = 0.18 * (1.0 - smoothstep(0.0, 1.0, r));
  float fall = 1.0 - 0.6 * smoothstep(0.75, 1.0, r);
  float k = clamp(core + rings * 0.45, 0.0, 1.0);
  float a = clamp(core + rings + glow, 0.0, 1.0) * fall * vA;
  gl_FragColor = vec4(ramp(k, 0.3), a);
}`;

/** A quad standing on its base, turned about its own vertical axis to face the camera. */
const PILLAR_VERT = /* glsl */ `
attribute float aLane; attribute float aTint;
uniform vec4 uLane;
varying vec2 vUv; varying float vA; varying float vTint;
void main() {
  vUv = uv;
  vA = uLane[int(aLane)];
  vTint = aTint;
  mat4 m = modelMatrix * instanceMatrix;
  vec3 base = m[3].xyz;
  float w = length(m[0].xyz);
  float h = length(m[1].xyz);
  vec2 toEye = cameraPosition.xz - base.xz;
  vec2 d = length(toEye) > 0.0001 ? normalize(toEye) : vec2(0.0, 1.0);
  vec3 side = vec3(-d.y, 0.0, d.x);
  vec3 p = base + side * position.x * w + vec3(0.0, position.y * h, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const PILLAR_FRAG = /* glsl */ `
${RAMP}
varying vec2 vUv; varying float vA; varying float vTint;
void main() {
  float across = pow(sin(vUv.x * 3.14159), 2.2);
  float along = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.45, vUv.y);
  float streak = 0.7 + 0.3 * sin(vUv.x * 12.0 + sin(vUv.y * 7.0 - uTime * 2.6) * 1.5);
  float rise = 0.8 + 0.2 * sin(vUv.y * 10.0 - uTime * 3.0);
  float k = clamp(across * (1.0 - vUv.y * 0.6), 0.0, 1.0);
  float a = across * along * streak * rise * vA * 0.85;
  gl_FragColor = vec4(ramp(k, vTint), a);
}`;

/** A camera-facing diamond that rises and turns over its gate's disc. */
const MOTE_VERT = /* glsl */ `
attribute float aLane; attribute vec4 aMote;
uniform vec4 uLane; uniform float uTime; uniform float uRise; uniform float uRadius;
varying vec2 vUv; varying float vA; varying float vTint;
void main() {
  vUv = uv;
  float age = fract(uTime * aMote.z + aMote.x);
  float turn = aMote.x * 6.2831853 + age * 1.4;
  float rad = aMote.y * uRadius * (1.0 - 0.35 * age);
  vec3 c = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  c += vec3(cos(turn) * rad, 0.3 + age * uRise, sin(turn) * rad);
  vec4 mv = viewMatrix * vec4(c, 1.0);
  float spin = aMote.x * 6.2831853 + uTime * 1.2;
  vec2 q = position.xy;
  mv.xy += vec2(q.x * cos(spin) - q.y * sin(spin), q.x * sin(spin) + q.y * cos(spin));
  vA = uLane[int(aLane)] * sin(age * 3.14159);
  vTint = aMote.w;
  gl_Position = projectionMatrix * mv;
}`;

const MOTE_FRAG = /* glsl */ `
${RAMP}
varying vec2 vUv; varying float vA; varying float vTint;
void main() {
  float d = abs(vUv.x - 0.5) * 2.0 + abs(vUv.y - 0.5) * 2.0;
  if (d > 1.0) discard;
  float body = smoothstep(1.0, 0.55, d);
  float core = smoothstep(0.45, 0.0, d);
  float a = clamp(body + core, 0.0, 1.0) * vA;
  gl_FragColor = vec4(ramp(clamp(core + body * 0.5, 0.0, 1.0), vTint), a);
}`;

/** The gate portals: add `root` to the scene, call `update` each frame. */
export interface GatePortals {
  readonly root: Group;
  /**
   * Draw the portals of `view`'s gates at `tick`, standing on `groundAt(x, z)`; `undefined` hides
   * them. Allocates nothing.
   */
  update(
    view: DefenseRenderView | undefined,
    tick: number,
    groundAt: (x: number, z: number) => number,
  ): void;
  dispose(): void;
}

/** Build the portals; `lowTier` keeps `VFX_LOW_PARTICLE_FRAC` of the motes. */
export function createGatePortals(lowTier: boolean): GatePortals {
  const root = new Group();
  root.visible = false;
  const geometries: BufferGeometry[] = [];
  const lane = new Vector4();
  const uniforms = {
    uRim: { value: colour("orb_xp") },
    uMint: { value: colour("orb_heal") },
    uBody: { value: colour("aqua_pale") },
    uCore: { value: colour("flower_white", HOT_GAIN) },
    uLane: { value: lane },
    uTime: { value: 0 },
    uRise: { value: MOTE_RISE_M },
    uRadius: { value: GATE_PORTAL_RADIUS_M * 0.8 },
  };
  const material = (vertexShader: string, fragmentShader: string): ShaderMaterial =>
    new ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    });
  const materials = [
    material(RING_VERT, RING_FRAG),
    material(PILLAR_VERT, PILLAR_FRAG),
    material(MOTE_VERT, MOTE_FRAG),
  ];

  const instanced = (
    geometry: BufferGeometry,
    mat: ShaderMaterial,
    count: number,
    laneOf: (i: number) => number,
  ): InstancedMesh => {
    geometries.push(geometry);
    geometry.setAttribute(
      "aLane",
      new InstancedBufferAttribute(
        Float32Array.from({ length: count }, (_, i) => laneOf(i)),
        1,
      ),
    );
    const mesh = new InstancedMesh(geometry, mat, count);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    root.add(mesh);
    return mesh;
  };

  // The disc lies flat; it is drawn in its own XY plane, so the plane is turned onto the ground.
  const ringGeometry = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const rings = instanced(ringGeometry, materials[0]!, LANE_COUNT, (i) => i);
  // Pillars stand on their base: the quad's bottom edge is at y = 0.
  const pillarGeometry = new PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const perGate = PILLARS.length;
  const pillars = instanced(pillarGeometry, materials[1]!, LANE_COUNT * perGate, (i) =>
    Math.floor(i / perGate),
  );
  pillarGeometry.setAttribute(
    "aTint",
    new InstancedBufferAttribute(
      Float32Array.from({ length: LANE_COUNT * perGate }, (_, i) => PILLARS[i % perGate]![3]),
      1,
    ),
  );
  // Mote `k` of every gate is instance `k * LANE_COUNT + lane`, so the LOW count keeps the first
  // motes of all four gates alike.
  const moteCount = GATE_MOTES * LANE_COUNT;
  const moteGeometry = new PlaneGeometry(MOTE_W_M, MOTE_H_M);
  const motes = instanced(moteGeometry, materials[2]!, moteCount, (i) => i % LANE_COUNT);
  const mote = new Float32Array(moteCount * 4);
  for (let i = 0; i < moteCount; i += 1) {
    mote[i * 4] = unit(i, 1);
    mote[i * 4 + 1] = 0.15 + 0.85 * Math.sqrt(unit(i, 2));
    mote[i * 4 + 2] = 0.18 + 0.22 * unit(i, 3);
    mote[i * 4 + 3] = unit(i, 4) < 0.35 ? 1 : 0;
  }
  moteGeometry.setAttribute("aMote", new InstancedBufferAttribute(mote, 4));
  motes.count = lowTier ? Math.round(GATE_MOTES * VFX_LOW_PARTICLE_FRAC) * LANE_COUNT : moteCount;

  const m = new Matrix4();
  let placedX = NaN;
  let placedZ = NaN;
  let placedR = NaN;
  const place = (view: DefenseRenderView, groundAt: (x: number, z: number) => number): void => {
    placedX = view.x;
    placedZ = view.z;
    placedR = view.gateR;
    for (let g = 0; g < LANE_COUNT; g += 1) {
      const x = view.x + GATE_DX[g]! * view.gateR;
      const z = view.z + GATE_DZ[g]! * view.gateR;
      const y = groundAt(x, z);
      m.makeScale(GATE_PORTAL_RADIUS_M, 1, GATE_PORTAL_RADIUS_M).setPosition(x, y + 0.04, z);
      rings.setMatrixAt(g, m);
      for (let p = 0; p < perGate; p += 1) {
        const [a, d, h] = PILLARS[p]!;
        const px = x + Math.cos(a) * d * GATE_PORTAL_RADIUS_M;
        const pz = z + Math.sin(a) * d * GATE_PORTAL_RADIUS_M;
        m.makeScale(PILLAR_W_M, h * PILLAR_H_M, 1).setPosition(px, y, pz);
        pillars.setMatrixAt(g * perGate + p, m);
      }
      m.makeTranslation(x, y, z);
      for (let k = 0; k < GATE_MOTES; k += 1) motes.setMatrixAt(k * LANE_COUNT + g, m);
    }
    rings.instanceMatrix.needsUpdate = true;
    pillars.instanceMatrix.needsUpdate = true;
    motes.instanceMatrix.needsUpdate = true;
  };

  return {
    root,
    update(view, tick, groundAt): void {
      root.visible = view !== undefined;
      if (view === undefined) return;
      if (view.x !== placedX || view.z !== placedZ || view.gateR !== placedR) place(view, groundAt);
      const t = tick / TICKS_PER_SECOND;
      uniforms.uTime.value = t;
      // Every portal stands for the whole vigil; the lanes that send monsters this wave burn
      // brighter, and pulse while the assault is on.
      const assault = view.phase === 1;
      for (let i = 0; i < LANE_COUNT; i += 1) {
        const open = (view.lanesMask & (1 << i)) !== 0;
        const on = assault ? 0.85 + 0.15 * Math.sin(t * 5 + i) : 0.7;
        lane.setComponent(i, open ? on : 0.22);
      }
    },
    dispose(): void {
      for (const geometry of geometries) geometry.dispose();
      for (const mat of materials) mat.dispose();
    },
  };
}
