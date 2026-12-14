/**
 * `render/world/goddess-actor` — Solenne on her dais, and everything she does (D-682).
 *
 * The figure is a rigged model (D-698), loaded the first time a defense view appears: it idles,
 * plays its cast clip for a bolt, a pulse or a starfall, its hit clip when she is hurt and its
 * death clip when she falls, all timed by the sim's tick. The dais and the orb are built from
 * `render/models/recipes/goddess`. Her effects
 * follow the three-layer rule of the skill VFX: a ribbon for Dawnbolt (core), a ground ring for
 * Radiant Pulse and Starfall (shell), and the sanctuary ring, the lane gate beams and the dome
 * (environment). All of them are additive shaders on a 3-stop Rim / Body / Hot Core ramp; there is
 * no dynamic light. Her range ring is the one ink-drawn mark: a dark ink stroke under ember dashes
 * at Dawnbolt's actual reach (`DefenseRenderView.boltRangeM`), alpha-blended so it reads as a line
 * on the ground. A counter in the snapshot's `defense` block steps on each event and the actor
 * starts the matching effect when it moves, so the picture is a pure function of the snapshot and
 * the tick.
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
  NormalBlending,
  type Object3D,
  Quaternion,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  TubeGeometry,
  PlaneGeometry,
  CatmullRomCurve3,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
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
const CAST_S = 0.7;
/** How fast she turns to face what she casts at, radians a second. */
const TURN_RAD_S = 5;
/** The bone her magic leaves from: her right hand, which the cast clip raises. */
const CAST_BONE = "hand_r";
const HIT_S = 0.4;
const BOLT_POOL = 3;
/** The figure's draw scale and the height it is scaled about (`SOLENNE_MODEL`). */
const FIGURE_SCALE = SOLENNE_MODEL.figureScale;
const DAIS_H = SOLENNE_MODEL.daisH;
/** The dome's radius and centre height: it closes over the drawn figure. */
const DOME_R = 3.4 * (1 + (SOLENNE_MODEL.figureScale - 1) * 0.6);
const DOME_Y = SOLENNE_MODEL.daisH + 0.95 * SOLENNE_MODEL.figureScale;
/**
 * The see-through fade: when the camera's view toward the hero passes within `FADE_RADIUS_M` of her
 * axis inside the first `FADE_RAY_M` metres (the hero stands about one camera distance ahead), or the
 * camera is inside her, the figure fades to `FADE_ALPHA` so the hero and the monsters behind her stay
 * in sight. It eases at `FADE_STEP` per tick.
 */
const FADE_RADIUS_M = 2.6;
const FADE_RAY_M = 7.5;
const FADE_ALPHA = 0.3;
const FADE_STEP = 0.08;

/** A copy of a shared world material for her figure alone, keeping its shader patches. */
function ownCopy<M extends MeshToonMaterial | MeshBasicMaterial>(shared: M): M {
  // `Material.copy` passes `userData` through JSON, which would flatten a texture kept there.
  const userData = shared.userData;
  shared.userData = {};
  const own = shared.clone() as M;
  shared.userData = userData;
  own.userData = userData;
  own.onBeforeCompile = shared.onBeforeCompile;
  own.customProgramCacheKey = shared.customProgramCacheKey;
  return own;
}

/** The range ring: its stroke width and dash length on the ground, metres. */
const RANGE_STROKE_M = 0.34;
const RANGE_DASH_M = 1.5;

/** A point of the authored figure, `[x, y, z]` above the dais, as drawn: scaled about the dais top. */
function figurePoint(p: readonly [number, number, number], out: Vector3): Vector3 {
  return out.set(p[0] * FIGURE_SCALE, DAIS_H + (p[1] - DAIS_H) * FIGURE_SCALE, p[2] * FIGURE_SCALE);
}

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
  // magic flowing down the beam: bright bands running from its base to its tip
  float flow = 1.0 + uFill * smoothstep(0.55, 1.0, sin(vP.y * 34.0 - uTime * 46.0));
  gl_FragColor = vec4(c * flow, uAlpha * (0.25 + 0.75 * core) * along * flick * flow);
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

/**
 * The range ring on a thin unit ring: an ink stroke with ember dashes over its middle that drift
 * slowly round. `uWidth` is the stroke's width over the radius, `uFill` the dash count. Alpha
 * blended, not additive, so the ink darkens the ground like a pen line.
 */
const RANGE_FRAG = /* glsl */ `
uniform vec3 uRim; uniform vec3 uBody; uniform vec3 uCore;
uniform float uAlpha; uniform float uTime; uniform float uWidth; uniform float uFill;
varying vec3 vP;
void main() {
  float r = length(vP.xy);
  float d = abs(r - (1.0 - uWidth));
  float stroke = smoothstep(uWidth, uWidth * 0.75, d);
  if (stroke <= 0.0) discard;
  float a = atan(vP.y, vP.x) / 6.2831853 + 0.5;
  float dash = step(fract(a * uFill + uTime * 0.03), 0.6);
  float mid = smoothstep(uWidth * 0.6, uWidth * 0.3, d) * dash;
  vec3 ember = mix(uBody, uCore, smoothstep(uWidth * 0.3, 0.0, d));
  vec3 c = mix(uRim, ember, mid);
  gl_FragColor = vec4(c, stroke * uAlpha * mix(0.55, 1.0, mid));
}`;

/**
 * A magic circle on the unit disc: four rings, twelve ticks, a cross of spokes, four star points
 * past the rim and a hot centre, revealed out to `uFront` and turned by `uTime`.
 */
const SIGIL_FRAG = /* glsl */ `
uniform vec3 uRim; uniform vec3 uBody; uniform vec3 uCore;
uniform float uAlpha; uniform float uTime; uniform float uFront;
varying vec3 vP;
float line(float d, float w) { return smoothstep(w, 0.0, abs(d)); }
void main() {
  float r = length(vP.xy);
  float a = atan(vP.y, vP.x) + uTime * 0.6;
  float rings = line(r - 0.93, 0.018) + line(r - 0.78, 0.012) + line(r - 0.52, 0.014) + 0.7 * line(r - 0.30, 0.01);
  float tick = step(abs(fract(a * 1.9099 + 0.5) - 0.5), 0.06) * step(0.78, r) * step(r, 0.93);
  float spoke = step(r, 0.93) * line(sin(a * 2.0) * r, 0.012);
  float star = line(sin(a * 2.0 + 1.5708) * r, 0.018 * (1.08 - r) * 8.0) * step(0.93, r) * step(r, 1.0);
  float core = exp(-r * r * 18.0);
  // a soft glow behind the circle and sixteen light rays turning the other way
  float glow = exp(-r * r * 3.2) * 0.45;
  float b = atan(vP.y, vP.x) - uTime * 0.9;
  float rays = pow(abs(cos(b * 8.0)), 26.0) * (0.55 + 0.45 * sin(b * 3.0 + uTime * 5.0)) * smoothstep(1.0, 0.25, r);
  float ink = clamp(rings + tick * 0.8 + spoke * 0.6 + star, 0.0, 1.0);
  float lit = clamp(ink + core + rays * 0.8, 0.0, 1.0);
  vec3 c = mix(uRim, mix(uBody, uCore, clamp(core + ink * 0.35 + rays * 0.4, 0.0, 1.0)), lit);
  c = mix(uBody, c, clamp(lit + 0.2, 0.0, 1.0));
  float shown = smoothstep(uFront, uFront - 0.06, r);
  gl_FragColor = vec4(c, clamp(ink + core * 0.9 + rays * 0.7 + glow, 0.0, 1.0) * uAlpha * shown);
}`;

/** A camera-facing quad: the mesh's position and scale, turned to the eye. */
const BILLBOARD_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main() {
  vP = position;
  vN = vec3(0.0, 0.0, 1.0); vV = vN;
  float size = length(modelMatrix[0].xyz);
  vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mv.xy += position.xy * size;
  gl_Position = projectionMatrix * mv;
}`;

/** A flare on a 2 x 2 quad: a soft glow, a hot core and `uFill` light rays, turned by `uTime`. */
const FLARE_FRAG = /* glsl */ `
uniform vec3 uRim; uniform vec3 uBody; uniform vec3 uCore;
uniform float uAlpha; uniform float uTime; uniform float uFill;
varying vec3 vP;
void main() {
  float r = length(vP.xy);
  float a = atan(vP.y, vP.x);
  float glow = exp(-r * r * 5.0);
  float core = exp(-r * r * 40.0);
  float rays = pow(abs(cos(a * uFill * 0.5 + uTime * 1.5)), 40.0) * smoothstep(1.0, 0.0, r);
  float rays2 = pow(abs(cos(a * uFill * 0.5 - uTime * 2.3 + 0.7)), 60.0) * smoothstep(0.7, 0.0, r);
  float lit = clamp(glow * 0.6 + core + rays + rays2 * 0.7, 0.0, 1.0);
  vec3 c = mix(uRim, mix(uBody, uCore, clamp(core + rays * 0.5, 0.0, 1.0)), clamp(lit * 1.4, 0.0, 1.0));
  gl_FragColor = vec4(c, lit * uAlpha * smoothstep(1.0, 0.85, r));
}`;

/** Ribbons that carry streaks of light along their length (their uv.x), from the hand to the target. */
const FLOW_VERT = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec3 vP; varying vec2 vUv;
void main() {
  vP = position; vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const FLOW_FRAG = /* glsl */ `
uniform vec3 uRim; uniform vec3 uBody; uniform vec3 uCore;
uniform float uAlpha; uniform float uTime;
varying vec3 vN; varying vec3 vV; varying vec2 vUv;
void main() {
  float facing = abs(dot(normalize(vN), normalize(vV)));
  float s = fract(vUv.x * 7.0 - uTime * 3.2);
  float streak = smoothstep(0.0, 0.7, s) * smoothstep(1.0, 0.8, s);
  float ends = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
  vec3 c = mix(uRim, mix(uBody, uCore, streak), 0.35 + 0.65 * facing);
  gl_FragColor = vec4(c, uAlpha * ends * (0.25 + 0.75 * streak) * (0.4 + 0.6 * facing));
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
  vertex: string = COMMON_VERT,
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
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  }) as FxMaterial;
}

/** What the actor asks of the loaded figure; `render/scene`'s character model is one. */
export interface GoddessFigure {
  readonly root: Object3D;
  readonly clipSeconds?: ReadonlyMap<string, number>;
  play(clip: string, rate?: number): void;
  update(dtSeconds: number): void;
  setOpacity?(alpha: number): void;
  /** The world height nothing of her is drawn below (her cape lies on it when she falls). */
  setFloor?(y: number): void;
  dispose(): void;
}

export type GoddessFigureSource = () => Promise<GoddessFigure>;

/** Solenne's actor: add `root` to the scene, call `update` each frame. */
export interface GoddessActor {
  readonly root: Group;
  /** How opaque her figure is drawn now: 1, or less while she stands between the camera and the hero. */
  readonly figureOpacity: number;
  /** Draw `view` at `tick`; `undefined` hides everything. `groundY` is the floor under the dais. Allocates nothing. */
  update(view: DefenseRenderView | undefined, tick: number, groundY: number): void;
  dispose(): void;
}

export function createGoddessActor(
  body: MeshToonMaterial,
  outline: MeshBasicMaterial,
  loadFigure?: GoddessFigureSource,
): GoddessActor {
  const root = new Group();
  const geometries: BufferGeometry[] = [];
  const materials: ShaderMaterial[] = [];
  // Her figure draws with its own copies of the world's body and ink materials, so it can fade
  // without touching anything else drawn with them. Same programs, so no new draw calls.
  const figureBody = ownCopy(body);
  const figureInk = ownCopy(outline);
  // The figure is drawn at FIGURE_SCALE, so its hulls are pushed out by the boss line's width over
  // the scale: on screen she carries the heavy ink line of a big figure, not a stretched unit line.
  const figureOutlineM = outlineWidthM("boss") / FIGURE_SCALE;
  const part = (
    model: {
      id: string;
      parts: readonly import("@/render/models").UnlanedRecipe["parts"][number][];
    },
    outlineM: number = figureOutlineM,
    fill: MeshToonMaterial = figureBody,
    ink: MeshBasicMaterial = figureInk,
  ): Group => {
    const geometry = buildModelGeometry(model);
    const hull = buildOutlineGeometry(geometry, outlineM);
    geometries.push(geometry, hull);
    const g = new Group();
    g.add(new Mesh(geometry, fill), new Mesh(hull, ink));
    return g;
  };

  const dais = part(SOLENNE_MODEL.dais, outlineWidthM("unit"), body, outline);
  dais.name = "goddess-dais";
  // `figure` stands on the dais top and carries the scale (and the breath); `model` puts the authored
  // parts back at their own heights inside it.
  const figure = new Group();
  figure.name = "goddess-figure";
  figure.position.y = DAIS_H;
  figure.scale.setScalar(FIGURE_SCALE);
  const model = new Group();
  model.position.y = -DAIS_H;
  const orbGroup = part(SOLENNE_MODEL.orb);
  orbGroup.position.set(...SOLENNE_MODEL.orbPos);
  // The camera is read where three hands it over, as the body is drawn; the fade uses last frame's.
  const eye = new Vector3();
  const look = new Vector3();
  let haveEye = false;
  const daisMesh = dais.children[0] as Mesh;
  daisMesh.frustumCulled = false; // drawn whenever she is in the world, so the camera is read
  daisMesh.onBeforeRender = (_r, _s, camera): void => {
    const e = camera.matrixWorld.elements;
    eye.set(e[12]!, e[13]!, e[14]!);
    look.set(-e[8]!, -e[9]!, -e[10]!);
    haveEye = true;
  };
  let opacity = 1;
  model.add(orbGroup);

  // The rigged figure, fetched the first time she is on the field.
  let body3d: GoddessFigure | null = null;
  let requested = false;
  let disposed = false;
  let clip = "";
  let clipUntil = -1e9;
  let lastTick = -1;
  let hand: Object3D | null = null;
  let aimYaw = 0;
  const handAt = new Vector3();
  const request = (): void => {
    if (requested || loadFigure === undefined) return;
    requested = true;
    loadFigure().then(
      (loaded) => {
        if (disposed) return loaded.dispose();
        body3d = loaded;
        figure.add(loaded.root);
        hand = loaded.root.getObjectByName(CAST_BONE) ?? null;
        // her magic leaves from her hand; the orb of the old figure goes
        orbGroup.visible = false;
        clip = "idle";
        loaded.play(clip);
      },
      (error: unknown) => console.error("goddess-actor: the figure did not load", error),
    );
  };
  figure.add(model);
  root.add(dais, figure);

  // Environment layer: the sanctuary ring, the dome and the lane gate beams.
  // The ring shader reads the planar radius in x/y, so the ring stays in XY and the mesh is laid flat.
  const ringXY = new RingGeometry(0, 1, 64);
  geometries.push(ringXY);
  const sanctuaryMat = fxMaterial(RING_FRAG, "flower_gold", "sun_warm", "ember_cream");
  const pulseMat = fxMaterial(SIGIL_FRAG, "sky_top", "water", "flower_white");
  const starMat = fxMaterial(RING_FRAG, "sky_top", "water", "flower_white");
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
  sanctuary.name = "goddess-sanctuary";
  // Her attack range: its own thin ring geometry, so the large radius costs no fill inside it.
  const rangeXY = new RingGeometry(0.9, 1, 160, 1);
  geometries.push(rangeXY);
  const rangeMat = fxMaterial(RANGE_FRAG, "ink", "water", "flower_white");
  rangeMat.blending = NormalBlending;
  materials.push(rangeMat);
  const range = new Mesh(rangeXY, rangeMat);
  range.name = "goddess-range";
  range.rotation.x = -Math.PI / 2;
  range.position.y = 0.08;
  range.frustumCulled = false;
  range.renderOrder = 2;
  range.visible = false;
  const pulse = flatRing(pulseMat, 0.1);
  const star = flatRing(starMat, 0.12);

  const domeGeometry = new SphereGeometry(1, 20, 14);
  geometries.push(domeGeometry);
  const domeMat = fxMaterial(BEAM_FRAG, "flower_gold", "sun_warm", "flower_white");
  materials.push(domeMat);
  const dome = new Mesh(domeGeometry, domeMat);
  dome.scale.setScalar(DOME_R);
  dome.position.y = DOME_Y;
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
  // Dawnbolt is a lance of light (core) wound with a spiral of light (flow), from her hand.
  const lanceGeometry = new CylinderGeometry(0.12, 1, 1, 10, 1, true);
  // Two strands wound round the lance, half a turn apart, as one geometry (one draw).
  const strand = (phase: number, thick: number): TubeGeometry => {
    const helix: Vector3[] = [];
    for (let k = 0; k <= 48; k += 1) {
      const u = k / 48;
      const a = u * Math.PI * 5 + phase;
      const r = 1 - 0.75 * u;
      helix.push(new Vector3(Math.cos(a) * r, u - 0.5, Math.sin(a) * r));
    }
    return new TubeGeometry(new CatmullRomCurve3(helix), 96, thick, 5, false);
  };
  const strands = [strand(0, 0.08), strand(Math.PI, 0.05)];
  const swirlGeometry = mergeGeometries(strands)!;
  for (const g of strands) g.dispose();
  const flareGeometry = new PlaneGeometry(2, 2);
  geometries.push(lanceGeometry, swirlGeometry, flareGeometry);
  const bolts: Mesh[] = [];
  const swirls: Mesh[] = [];
  const flares: Mesh[] = [];
  const flowMats: FxMaterial[] = [];
  const flareMats: FxMaterial[] = [];
  for (let i = 0; i < BOLT_POOL; i += 1) {
    const boltMat = fxMaterial(BEAM_FRAG, "sky_top", "water", "flower_white");
    boltMats.push(boltMat);
    materials.push(boltMat);
    const b = new Mesh(lanceGeometry, boltMat);
    b.frustumCulled = false;
    b.renderOrder = 4;
    b.visible = false;
    bolts.push(b);
    boltMat.uniforms.uFill.value = 0.7;
    const flowMat = fxMaterial(FLOW_FRAG, "sky_top", "water", "flower_white", FLOW_VERT);
    const flareMat = fxMaterial(FLARE_FRAG, "sky_top", "water", "flower_white", BILLBOARD_VERT);
    flareMat.uniforms.uFill.value = 12;
    flowMats.push(flowMat);
    flareMats.push(flareMat);
    materials.push(flowMat, flareMat);
    const w = new Mesh(swirlGeometry, flowMat);
    w.frustumCulled = false;
    w.renderOrder = 5;
    w.visible = false;
    swirls.push(w);
    // Where the lance lands: a burst of glow and light rays.
    const f = new Mesh(flareGeometry, flareMat);
    f.frustumCulled = false;
    f.renderOrder = 7;
    f.visible = false;
    flares.push(f);
  }
  // The cast sigil: a magic circle before her hand while she casts (shell).
  const sigilMat = fxMaterial(SIGIL_FRAG, "sky_top", "water", "flower_white");
  materials.push(sigilMat);
  const sigil = new Mesh(ringXY, sigilMat);
  sigil.name = "goddess-sigil";
  sigil.frustumCulled = false;
  sigil.renderOrder = 6;
  sigil.visible = false;
  root.add(sanctuary, range, pulse, star, dome, sigil, ...gates, ...bolts, ...swirls, ...flares);
  root.visible = false;

  // Effect clocks: the tick each began, or -1e9 for never. Read from the snapshot's counters.
  let seenBolt = 0;
  let seenPulse = 0;
  let seenStar = 0;
  let seenHurt = 0;
  let boltAt = -1e9;
  let pulseAt = -1e9;
  let starAt = -1e9;
  let hurtAt = -1e9;
  let nextBolt = 0;
  const boltStart = new Vector3();
  const boltEnd = new Vector3();
  const boltDir = new Vector3();
  const up = new Vector3(0, 1, 0);
  const quat = new Quaternion();
  const spin = new Quaternion();
  const boltBornAt = new Float64Array(BOLT_POOL).fill(-1e9);
  const boltFrom = [new Vector3(), new Vector3(), new Vector3()];
  const boltTo = [new Vector3(), new Vector3(), new Vector3()];
  const hz = TICKS_PER_SECOND;

  /** Whether the view from `eye` along `look` toward the hero passes through her figure at (x, z). */
  const blocksView = (x: number, z: number, groundY: number): boolean => {
    if (!haveEye) return false;
    const top = groundY + DAIS_H + 3.5 * FIGURE_SCALE;
    if (eye.y > top) return false;
    const ex = eye.x - x;
    const ez = eye.z - z;
    if (ex * ex + ez * ez <= FADE_RADIUS_M * FADE_RADIUS_M) return true;
    // Closest approach of the planar ray to her axis within the first FADE_RAY_M metres.
    const lx = look.x;
    const lz = look.z;
    const planar = Math.hypot(lx, lz);
    if (planar < 1e-4) return false;
    const reach = FADE_RAY_M * planar;
    const along = Math.max(0, Math.min(reach, -(ex * lx + ez * lz) / planar));
    const px = ex + (lx / planar) * along;
    const pz = ez + (lz / planar) * along;
    return px * px + pz * pz <= FADE_RADIUS_M * FADE_RADIUS_M;
  };
  let fadeTick = -1;

  return {
    root,
    get figureOpacity(): number {
      return opacity;
    },
    update(view, tick, groundY): void {
      if (view === undefined) {
        root.visible = false;
        return;
      }
      root.visible = true;
      request();
      const t = tick / hz;
      root.position.set(view.x, groundY, view.z);

      // See-through when she stands in the way of the view, eased per tick.
      const target = blocksView(view.x, view.z, groundY) ? FADE_ALPHA : 1;
      const steps = fadeTick < 0 ? 0 : Math.max(0, Math.min(10, tick - fadeTick));
      fadeTick = tick;
      opacity =
        target < opacity
          ? Math.max(target, opacity - FADE_STEP * steps)
          : Math.min(target, opacity + FADE_STEP * steps);
      const seeThrough = opacity < 0.999;
      figureBody.transparent = seeThrough;
      figureInk.transparent = seeThrough;
      figureBody.opacity = opacity;
      figureInk.opacity = opacity;
      body3d?.setOpacity?.(opacity);
      for (const m of materials) m.uniforms.uTime!.value = t;

      if (view.boltSeq !== seenBolt) {
        seenBolt = view.boltSeq;
        boltAt = tick;
        const slot = nextBolt;
        nextBolt = (nextBolt + 1) % BOLT_POOL;
        boltBornAt[slot] = tick;
        // From the palm orb, where the scaled figure holds it, to the monster, in world space.
        figurePoint(SOLENNE_MODEL.orbPos, boltFrom[slot]!);
        boltFrom[slot]!.x += view.x;
        boltFrom[slot]!.y += groundY;
        boltFrom[slot]!.z += view.z;
        boltTo[slot]!.set(view.boltX, groundY + 0.9, view.boltZ);
        aimYaw = Math.atan2(view.boltX - view.x, view.boltZ - view.z);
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
        hurtAt = tick;
      }

      // The figure's clip: death holds; a cast beats a hit; both fall back to idle.
      if (body3d !== null) {
        let next = clip;
        if (view.hpFrac <= 0) next = "death";
        else if (clip === "death" || tick >= clipUntil) next = "idle";
        const casting = boltAt === tick || pulseAt === tick || starAt === tick;
        const struck = hurtAt === tick && next === "idle";
        if (next !== "death" && next !== "cast" && (casting || struck)) {
          next = casting ? "cast" : "hit";
          const seconds = casting ? CAST_S : HIT_S;
          clipUntil = tick + seconds * hz;
          body3d.play(next, (body3d.clipSeconds?.get(next) ?? seconds) / seconds);
        } else if (next !== clip) {
          body3d.play(next);
        }
        clip = next;
        const passed = lastTick < 0 ? 0 : Math.max(0, Math.min(hz, tick - lastTick));
        // she turns toward her last target, the short way round
        const turn = Math.atan2(
          Math.sin(aimYaw - figure.rotation.y),
          Math.cos(aimYaw - figure.rotation.y),
        );
        const most = (TURN_RAD_S * passed) / hz;
        if (view.hpFrac > 0) figure.rotation.y += Math.max(-most, Math.min(most, turn));
        body3d.update(passed / hz);
        body3d.setFloor?.(groundY + DAIS_H);
      }
      lastTick = tick;
      // Where her casting hand is now, in world space.
      const haveHand = hand !== null;
      if (hand !== null) {
        root.updateMatrixWorld(true);
        hand.getWorldPosition(handAt);
      }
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

      // Her range: Dawnbolt's reach, read from the snapshot so a Radiance range tier grows it.
      range.visible = view.boltRangeM > 0;
      if (range.visible) {
        range.scale.setScalar(view.boltRangeM);
        rangeMat.uniforms.uWidth.value = RANGE_STROKE_M / view.boltRangeM;
        rangeMat.uniforms.uFill.value = Math.max(
          8,
          Math.round((Math.PI * 2 * view.boltRangeM) / (RANGE_DASH_M * 1.6)),
        );
        // A little brighter while a bolt is in the air, so the ring reads as the bolt's reach.
        rangeMat.uniforms.uAlpha.value = 0.75 + 0.25 * cast;
      }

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
        dome.scale.setScalar(DOME_R + 0.08 * Math.sin(t * 4));
      }
      // The cast sigil, before her hand, facing what she casts at.
      const castAge = tick - Math.max(boltAt, pulseAt, starAt);
      sigil.visible = haveHand && castAge >= 0 && castAge < CAST_S * hz;
      if (sigil.visible) {
        const u = castAge / (CAST_S * hz);
        const aimed = castAge === tick - boltAt;
        if (aimed) boltDir.set(view.boltX - handAt.x, 0, view.boltZ - handAt.z);
        else boltDir.set(Math.sin(figure.rotation.y), 0, Math.cos(figure.rotation.y));
        if (boltDir.lengthSq() < 1e-6) boltDir.set(0, 0, 1);
        boltDir.normalize();
        sigil.position.set(
          handAt.x + boltDir.x * 0.45 - view.x,
          handAt.y - groundY,
          handAt.z + boltDir.z * 0.45 - view.z,
        );
        boltEnd.copy(handAt).addScaledVector(boltDir, 2);
        sigil.lookAt(boltEnd);
        sigil.scale.setScalar(1.4 * Math.min(1, u * 6));
        sigilMat.uniforms.uFront.value = Math.min(1.06, u * 7);
        sigilMat.uniforms.uAlpha.value = 1 - u * u;
      }
      // Dawnbolt: a lance from her hand to the monster, wound with a turning spiral.
      for (let i = 0; i < BOLT_POOL; i += 1) {
        const bu = (tick - boltBornAt[i]!) / (BOLT_LIFE_S * hz);
        const b = bolts[i]!;
        const swirl = swirls[i]!;
        b.visible = bu >= 0 && bu < 1;
        const flare = flares[i]!;
        swirl.visible = b.visible;
        flare.visible = b.visible;
        if (!b.visible) continue;
        boltStart.copy(haveHand ? handAt : boltFrom[i]!);
        boltEnd.copy(boltTo[i]!);
        boltDir.subVectors(boltEnd, boltStart);
        const len = boltDir.length();
        if (len < 1e-3) {
          b.visible = false;
          swirl.visible = false;
          flare.visible = false;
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
        const w = 0.16 * (1 - bu * 0.6);
        b.scale.set(w, len, w);
        spin.setFromAxisAngle(up, t * 14 + i);
        swirl.position.copy(b.position);
        swirl.quaternion.copy(quat).multiply(spin);
        swirl.scale.set(w * 2.4, len, w * 2.4);
        boltMats[i]!.uniforms.uAlpha.value = 1 - bu;
        flowMats[i]!.uniforms.uAlpha.value = 1 - bu * bu;
        flare.position.set(boltEnd.x - view.x, boltEnd.y - groundY, boltEnd.z - view.z);
        flare.scale.setScalar(0.9 + 1.6 * Math.sqrt(bu));
        flareMats[i]!.uniforms.uAlpha.value = Math.min(1, bu * 8) * (1 - bu);
      }
    },
    dispose(): void {
      disposed = true;
      body3d?.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      figureBody.dispose();
      figureInk.dispose();
      root.removeFromParent();
    },
  };
}
