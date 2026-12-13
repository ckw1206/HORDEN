/**
 * `render/world/goddess-actor` — Solenne on her dais, and everything she does (D-682).
 *
 * The figure is the segmented model of `render/models/recipes/goddess`, drawn with the world's toon
 * body and ink outline: a body, three cloak panels, a halo and a flame orb, each its own mesh so the
 * cloak sways, the halo turns and the orb pulses with no skeleton. Her effects follow the three-layer
 * rule of the skill VFX: a ribbon for Dawnbolt (core), a ground ring for Radiant Pulse and Starfall
 * (shell), and the sanctuary ring, the lane gate beams and the dome (environment). All of them are
 * additive shaders on a 3-stop Rim / Body / Hot Core ramp; there is no dynamic light. A counter in the
 * snapshot's `defense` block steps on each event and the actor starts the matching effect when it
 * moves, so the picture is a pure function of the snapshot and the tick.
 *
 * Draw calls: the model is four meshes with outlines (8); the effects are at most ten meshes
 * (sanctuary, pulse, starfall, dome, three bolts, four gate beams share one geometry).
 */

import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  Quaternion,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from "three";
import type { DefenseRenderView } from "@/core/contracts";
import { GODDESS, LANE_COUNT } from "@/content/defense";
import { TICKS_PER_SECOND } from "@/core/time";
import {
  PALETTE_LINEAR,
  SOLENNE_MODEL,
  buildModelGeometry,
  buildOutlineGeometry,
  outlineWidthM,
  type PaletteToken,
} from "@/render/models";

const GATE_DX = [0, 1, 0, -1] as const;
const GATE_DZ = [1, 0, -1, 0] as const;
const BOLT_LIFE_S = 0.22;
const PULSE_LIFE_S = 0.55;
const STAR_LIFE_S = 1.0;
const FLINCH_S = 0.28;
const BOLT_POOL = 3;

function colour(token: PaletteToken): Color {
  const [r, g, b] = PALETTE_LINEAR[token];
  return new Color(r, g, b);
}

const COMMON_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying vec3 vP;
void main() {
  vP = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

/** A soft beam or shell: Fresnel picks Rim at the silhouette, Body inside and Hot Core on the axis. */
const BEAM_FRAG = /* glsl */ `
uniform vec3 uRim; uniform vec3 uBody; uniform vec3 uCore;
uniform float uAlpha; uniform float uTime; uniform float uFadeY;
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main() {
  float facing = abs(dot(normalize(vN), normalize(vV)));
  float core = pow(facing, 2.4);
  vec3 c = mix(uRim, mix(uBody, uCore, smoothstep(0.55, 1.0, core)), smoothstep(0.1, 0.8, core));
  float along = mix(1.0, smoothstep(-0.5, 0.5, vP.y), uFadeY);
  float flick = 0.88 + 0.12 * sin(uTime * 22.0 + vP.y * 9.0);
  gl_FragColor = vec4(c, uAlpha * (0.25 + 0.75 * core) * along * flick);
}`;

/** A flat shockwave ring on the unit-radius ring geometry: a bright front at `uFront` with a fill behind it. */
const RING_FRAG = /* glsl */ `
uniform vec3 uRim; uniform vec3 uBody; uniform vec3 uCore;
uniform float uAlpha; uniform float uFront; uniform float uWidth; uniform float uFill;
varying vec3 vP;
void main() {
  float r = length(vP.xy);
  float d = abs(r - uFront);
  float band = smoothstep(uWidth, 0.0, d);
  float behind = step(r, uFront) * uFill * (0.4 + 0.6 * r / max(uFront, 0.001));
  vec3 c = mix(uRim, mix(uBody, uCore, band), clamp(band + behind, 0.0, 1.0));
  float a = clamp(band + behind, 0.0, 1.0) * uAlpha * smoothstep(1.02, 0.9, r);
  gl_FragColor = vec4(c, a);
}`;

type Uniform<T> = { value: T };

interface FxMaterial extends ShaderMaterial {
  uniforms: {
    uRim: Uniform<Color>;
    uBody: Uniform<Color>;
    uCore: Uniform<Color>;
    uAlpha: Uniform<number>;
    uTime: Uniform<number>;
    uFadeY: Uniform<number>;
    uFront: Uniform<number>;
    uWidth: Uniform<number>;
    uFill: Uniform<number>;
  };
}

function fxMaterial(
  fragment: string,
  rim: PaletteToken,
  body: PaletteToken,
  core: PaletteToken,
): FxMaterial {
  return new ShaderMaterial({
    uniforms: {
      uRim: { value: colour(rim) },
      uBody: { value: colour(body) },
      uCore: { value: colour(core) },
      uAlpha: { value: 0 },
      uTime: { value: 0 },
      uFadeY: { value: 0 },
      uFront: { value: 1 },
      uWidth: { value: 0.08 },
      uFill: { value: 0 },
    },
    vertexShader: COMMON_VERT,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  }) as FxMaterial;
}

/** Solenne's actor: add `root` to the scene, call `update` each frame. */
export interface GoddessActor {
  readonly root: Group;
  /** Draw `view` at `tick`; `undefined` hides everything. `groundY` is the floor under the dais. Allocates nothing. */
  update(view: DefenseRenderView | undefined, tick: number, groundY: number): void;
  dispose(): void;
}

export function createGoddessActor(
  body: MeshToonMaterial,
  outline: MeshBasicMaterial,
): GoddessActor {
  const root = new Group();
  const geometries: BufferGeometry[] = [];
  const materials: ShaderMaterial[] = [];
  const part = (model: {
    id: string;
    parts: readonly import("@/render/models").UnlanedRecipe["parts"][number][];
  }): Group => {
    const geometry = buildModelGeometry(model);
    const hull = buildOutlineGeometry(geometry, outlineWidthM("unit"));
    geometries.push(geometry, hull);
    const g = new Group();
    g.add(new Mesh(geometry, body), new Mesh(hull, outline));
    return g;
  };

  const figure = new Group();
  const bodyGroup = part(SOLENNE_MODEL.body);
  const cloaks = SOLENNE_MODEL.cloak.map((c) => part(c));
  const haloGroup = part(SOLENNE_MODEL.halo);
  const orbGroup = part(SOLENNE_MODEL.orb);
  const cloakPivot = new Group();
  cloakPivot.position.set(0, 1.9, -0.3);
  for (const c of cloaks) {
    c.position.set(0, -1.9, 0.3);
    cloakPivot.add(c);
  }
  haloGroup.position.set(0, SOLENNE_MODEL.haloY, 0);
  orbGroup.position.set(...SOLENNE_MODEL.orbPos);
  figure.add(bodyGroup, cloakPivot, haloGroup, orbGroup);
  root.add(figure);

  // Environment layer: the sanctuary ring, the dome and the lane gate beams.
  // The ring shader reads the planar radius in x/y, so the ring stays in XY and the mesh is laid flat.
  const ringXY = new RingGeometry(0, 1, 64);
  geometries.push(ringXY);
  const sanctuaryMat = fxMaterial(RING_FRAG, "flower_gold", "sun_warm", "ember_cream");
  const pulseMat = fxMaterial(RING_FRAG, "fire", "ember_flame", "ember_cream");
  const starMat = fxMaterial(RING_FRAG, "flower_gold", "ember_cream", "flower_white");
  materials.push(sanctuaryMat, pulseMat, starMat);
  const flatRing = (mat: ShaderMaterial, y: number): Mesh => {
    const m = new Mesh(ringXY, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    m.frustumCulled = false;
    m.renderOrder = 2;
    m.visible = false;
    return m;
  };
  const sanctuary = flatRing(sanctuaryMat, 0.06);
  const pulse = flatRing(pulseMat, 0.1);
  const star = flatRing(starMat, 0.12);

  const domeGeometry = new SphereGeometry(1, 20, 14);
  geometries.push(domeGeometry);
  const domeMat = fxMaterial(BEAM_FRAG, "flower_gold", "sun_warm", "flower_white");
  materials.push(domeMat);
  const dome = new Mesh(domeGeometry, domeMat);
  dome.scale.setScalar(3.4);
  dome.position.y = 1.4;
  dome.visible = false;
  dome.renderOrder = 3;

  const beamGeometry = new CylinderGeometry(1, 1, 1, 10, 1, true);
  geometries.push(beamGeometry);
  const gateMats: FxMaterial[] = [];
  const boltMats: FxMaterial[] = [];
  const gates: Mesh[] = [];
  for (let i = 0; i < LANE_COUNT; i += 1) {
    const gateMat = fxMaterial(BEAM_FRAG, "sun_warm", "flower_gold", "flower_white");
    gateMats.push(gateMat);
    materials.push(gateMat);
    const g = new Mesh(beamGeometry, gateMat);
    g.scale.set(0.35, 7, 0.35);
    g.frustumCulled = false;
    g.renderOrder = 2;
    g.visible = false;
    gates.push(g);
  }
  const bolts: Mesh[] = [];
  for (let i = 0; i < BOLT_POOL; i += 1) {
    const boltMat = fxMaterial(BEAM_FRAG, "fire", "ember_flame", "flower_white");
    boltMats.push(boltMat);
    materials.push(boltMat);
    const b = new Mesh(beamGeometry, boltMat);
    b.frustumCulled = false;
    b.renderOrder = 4;
    b.visible = false;
    bolts.push(b);
  }
  root.add(sanctuary, pulse, star, dome, ...gates, ...bolts);
  root.visible = false;

  // Effect clocks: the tick each began, or -1e9 for never. Read from the snapshot's counters.
  let seenBolt = 0;
  let seenPulse = 0;
  let seenStar = 0;
  let seenHurt = 0;
  let boltAt = -1e9;
  let pulseAt = -1e9;
  let starAt = -1e9;
  let flinchAt = -1e9;
  let nextBolt = 0;
  const boltStart = new Vector3();
  const boltEnd = new Vector3();
  const boltDir = new Vector3();
  const up = new Vector3(0, 1, 0);
  const quat = new Quaternion();
  const boltBornAt = new Float64Array(BOLT_POOL).fill(-1e9);
  const boltFrom = [new Vector3(), new Vector3(), new Vector3()];
  const boltTo = [new Vector3(), new Vector3(), new Vector3()];
  const hz = TICKS_PER_SECOND;

  return {
    root,
    update(view, tick, groundY): void {
      if (view === undefined) {
        root.visible = false;
        return;
      }
      root.visible = true;
      const t = tick / hz;
      root.position.set(view.x, groundY, view.z);
      for (const m of materials) m.uniforms.uTime!.value = t;

      if (view.boltSeq !== seenBolt) {
        seenBolt = view.boltSeq;
        boltAt = tick;
        const slot = nextBolt;
        nextBolt = (nextBolt + 1) % BOLT_POOL;
        boltBornAt[slot] = tick;
        // From the palm orb to the monster, in world space.
        boltFrom[slot]!.set(
          view.x + SOLENNE_MODEL.orbPos[0],
          groundY + SOLENNE_MODEL.orbPos[1],
          view.z + SOLENNE_MODEL.orbPos[2],
        );
        boltTo[slot]!.set(view.boltX, groundY + 0.9, view.boltZ);
      }
      if (view.pulseSeq !== seenPulse) {
        seenPulse = view.pulseSeq;
        pulseAt = tick;
      }
      if (view.starfallSeq !== seenStar) {
        seenStar = view.starfallSeq;
        starAt = tick;
      }
      if (view.hurtSeq !== seenHurt) {
        seenHurt = view.hurtSeq;
        flinchAt = tick;
      }

      // The figure: breathing, a flinch back on a hit, and the cast lift of the orb.
      const flinch = Math.max(0, 1 - (tick - flinchAt) / (FLINCH_S * hz));
      figure.scale.set(1, 1 + 0.012 * Math.sin(t * 1.7), 1);
      figure.rotation.x = -0.07 * flinch * flinch;
      for (let i = 0; i < cloaks.length; i += 1) {
        cloaks[i]!.rotation.x = 0.07 * Math.sin(t * 1.2 + i * 1.7) + 0.05 * flinch;
        cloaks[i]!.rotation.z = 0.05 * Math.sin(t * 0.9 + i * 2.3) * (i === 0 ? 0.4 : 1);
      }
      const tierSum = view.tiers.reduce((a, b) => a + b, 0);
      haloGroup.rotation.y = t * 0.55;
      haloGroup.position.y = SOLENNE_MODEL.haloY + 0.06 * Math.sin(t * 1.4);
      haloGroup.scale.setScalar(1 + 0.025 * tierSum);
      const cast = Math.max(0, 1 - (tick - boltAt) / (0.25 * hz));
      orbGroup.position.y = SOLENNE_MODEL.orbPos[1] + 0.05 * Math.sin(t * 2.6) + 0.12 * cast;
      orbGroup.scale.setScalar(1 + 0.45 * cast + 0.06 * Math.sin(t * 5.0));
      orbGroup.rotation.y = t * 1.8;

      // Environment: the sanctuary shows the whole run, gates glow on open lanes.
      sanctuary.visible = true;
      sanctuary.scale.setScalar(view.sanctuaryR);
      sanctuaryMat.uniforms.uFront.value = 0.97;
      sanctuaryMat.uniforms.uWidth.value = 0.035;
      sanctuaryMat.uniforms.uFill.value = 0.16 + 0.04 * Math.sin(t * 1.5);
      sanctuaryMat.uniforms.uAlpha.value = 0.9;

      const assault = view.phase === 1;
      for (let i = 0; i < LANE_COUNT; i += 1) {
        const open = (view.lanesMask & (1 << i)) !== 0;
        const g = gates[i]!;
        g.visible = open || assault;
        // The root already carries the goddess's position, so a gate sits at its offset from her.
        g.position.set(GATE_DX[i]! * view.gateR, 3.5, GATE_DZ[i]! * view.gateR);
        const pulseGate = assault ? 0.55 + 0.35 * Math.sin(t * 6 + i) : 0.28;
        gateMats[i]!.uniforms.uAlpha.value = open ? pulseGate : 0.08;
        gateMats[i]!.uniforms.uFadeY.value = 1;
      }

      // Radiant Pulse: a fast ring out to her pulse radius.
      const pu = (tick - pulseAt) / (PULSE_LIFE_S * hz);
      pulse.visible = pu >= 0 && pu < 1;
      if (pulse.visible) {
        pulse.scale.setScalar(GODDESS.pulseRadiusM);
        pulseMat.uniforms.uFront.value = 0.15 + 0.85 * (1 - (1 - pu) * (1 - pu));
        pulseMat.uniforms.uWidth.value = 0.09;
        pulseMat.uniforms.uFill.value = 0.4 * (1 - pu);
        pulseMat.uniforms.uAlpha.value = 1 - pu * pu;
      }
      // Starfall: one slow arena ring.
      const su = (tick - starAt) / (STAR_LIFE_S * hz);
      star.visible = su >= 0 && su < 1;
      if (star.visible) {
        star.scale.setScalar(view.gateR + 12);
        starMat.uniforms.uFront.value = su;
        starMat.uniforms.uWidth.value = 0.06;
        starMat.uniforms.uFill.value = 0.25 * (1 - su);
        starMat.uniforms.uAlpha.value = 1 - su;
      }
      // The dome.
      dome.visible = view.domeOn;
      if (dome.visible) {
        domeMat.uniforms.uAlpha.value = 0.55 + 0.15 * Math.sin(t * 9);
        dome.scale.setScalar(3.4 + 0.08 * Math.sin(t * 4));
      }
      // Dawnbolt ribbons, local to the root.
      for (let i = 0; i < BOLT_POOL; i += 1) {
        const bu = (tick - boltBornAt[i]!) / (BOLT_LIFE_S * hz);
        const b = bolts[i]!;
        b.visible = bu >= 0 && bu < 1;
        if (!b.visible) continue;
        boltStart.copy(boltFrom[i]!);
        boltEnd.copy(boltTo[i]!);
        boltDir.subVectors(boltEnd, boltStart);
        const len = boltDir.length();
        if (len < 1e-3) {
          b.visible = false;
          continue;
        }
        boltDir.multiplyScalar(1 / len);
        quat.setFromUnitVectors(up, boltDir);
        b.quaternion.copy(quat);
        // Midpoint in root-local space.
        b.position.set(
          (boltStart.x + boltEnd.x) / 2 - view.x,
          (boltStart.y + boltEnd.y) / 2 - groundY,
          (boltStart.z + boltEnd.z) / 2 - view.z,
        );
        const w = 0.11 * (1 - bu * 0.7);
        b.scale.set(w, len, w);
        boltMats[i]!.uniforms.uAlpha.value = 1 - bu;
      }
    },
    dispose(): void {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      root.removeFromParent();
    },
  };
}
