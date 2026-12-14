/**
 * `render/effects/skill-kit` — the building blocks of the layered normal-skill effects
 * (`23` §3, §6, R-25.7). L4, three.js.
 *
 * A skill's look is a few {@link InstLayer}s: one instanced mesh each, pre-built with a fixed
 * capacity. Every instance carries its own birth time, so the vertex shader computes the age from
 * the shared `uTime` and nothing is updated per frame on the CPU: a cast, hit or projectile writes
 * a few floats into a ring of slots and the oldest slot is recycled. Four layer kinds share one
 * vertex shader each (`body`, `motes`, `ground`, `billboard`); the fragment shader of every layer is
 * the skill's own and goes through the shared ramp, soft-depth and flipbook chunks of `ult-glsl`.
 */

import {
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  Vector4,
  type BufferGeometry,
  type Camera,
  type IUniform,
  type Scene,
  type ShaderMaterial,
  type WebGLRenderer,
} from "three";
import {
  ULT_RAMPS,
  ultMaterial,
  type UltMaterialOptions,
  type UltRamp,
  type UltShared,
} from "./ult-material";
import type { SkillFxDef, SkillRampKey } from "./skill-fx-data";

/** The ramps of the layered skills, by key (`23` §4; Ice is Water's cold variant). */
export const SKILL_RAMPS: Readonly<Partial<Record<SkillRampKey, UltRamp>>> = {
  fire: ULT_RAMPS.fire!,
  ice: { rim: 0x05204d, body: 0x1a8cff, hot: 0xe6ffff, bodyGain: 1.3, hotGain: 2.3 },
  lightning: { rim: 0x1e1250, body: 0x7b5cff, hot: 0xf2ecff, bodyGain: 1.6, hotGain: 3 },
  poison: { rim: 0x2b1a3d, body: 0xa6e82a, hot: 0xdfff6a, bodyGain: 1.5, hotGain: 2.2 },
  // The Star Fall event's star: the palette's `flower_gold` body and `flower_white` core.
  star: { rim: 0x4a2f0c, body: 0xffd45e, hot: 0xfff6ee, bodyGain: 1.5, hotGain: 2.6 },
};

/** The ramp of `key`; throws for a key with no ramp. */
export function skillRamp(key: SkillRampKey): UltRamp {
  const ramp = SKILL_RAMPS[key];
  if (ramp === undefined) throw new Error(`render/effects/skill-kit: no ramp for "${key}"`);
  return ramp;
}

/** A deterministic stream, so two builds draw the same particles. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `base` drawn `count` times with a random `aSeed` (vec4) per instance; shares `base`'s buffers. */
export function instanced(
  base: BufferGeometry,
  count: number,
  seed: number,
): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute("position", base.getAttribute("position"));
  const normal = base.getAttribute("normal");
  if (normal !== undefined) g.setAttribute("normal", normal);
  const uv = base.getAttribute("uv");
  if (uv !== undefined) g.setAttribute("uv", uv);
  const rand = seeded(seed);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i += 1) seeds[i] = rand();
  g.setAttribute("aSeed", new InstancedBufferAttribute(seeds, 4));
  g.instanceCount = count;
  return g;
}

/** The meshes of the whole skill stage: one group, one warm-up, one disposal. */
export interface SkillLayers {
  readonly group: Group;
  add(geometry: BufferGeometry, material: ShaderMaterial, order: number): Mesh;
  /** Compile every program and upload every buffer now, against the scene it draws in. */
  precompile(renderer: WebGLRenderer, camera: Camera, scene: Scene, time: IUniform<number>): void;
  dispose(): void;
}

export function createSkillLayers(): SkillLayers {
  const group = new Group();
  group.visible = false;
  const meshes: Mesh[] = [];
  const geometries: BufferGeometry[] = [];
  const materials: ShaderMaterial[] = [];
  return {
    group,
    add(geometry, material, order): Mesh {
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      mesh.visible = false;
      group.add(mesh);
      meshes.push(mesh);
      geometries.push(geometry);
      materials.push(material);
      return mesh;
    },
    precompile(renderer, camera, scene, time): void {
      group.visible = true;
      for (const mesh of meshes) mesh.visible = true;
      renderer.compile(group, camera, scene);
      // One real draw uploads the buffers and textures now, not on the first cast.
      time.value = 0;
      renderer.render(group, camera);
      for (const mesh of meshes) mesh.visible = false;
    },
    dispose(): void {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      group.removeFromParent();
      group.clear();
      meshes.length = 0;
    },
  };
}

/** What every skill material shares: the ultimates' uniforms, the clock and the flash multiplier. */
export interface SkillShared extends UltShared {
  /** Seconds on the presentation clock; every instance's age is `uTime - birth`. */
  uTime: IUniform<number>;
  /** `VFX_REDUCED_FLASH_MULT` under reduced motion, else 1. */
  uFlash: IUniform<number>;
}

export function createSkillShared(ult: UltShared): SkillShared {
  return { ...ult, uTime: { value: 0 }, uFlash: { value: 1 } };
}

/** The tag an instance of a dead slot carries: older than any lifetime, so the vertex shader culls it. */
const DEAD = -1e4;

/**
 * One instanced mesh with a body region (rewritten every frame: attached projectiles) and a ring
 * region (written when something happens, recycled oldest first).
 *
 * Per instance: `aO` is `(x, y, z, birth)` and `aA` is `(a0, a1, scale, mode)`, whose first two
 * floats the layer's shader reads as a heading, a roll or a second point.
 */
export interface InstLayer {
  readonly mesh: Mesh;
  readonly bodyCap: number;
  readonly capacity: number;
  /** Bodies written this frame. */
  bodyCount: number;
  /** The clock time after which the ring region draws nothing, seconds. */
  liveUntil: number;
  beginBodies(): void;
  /** Write a body (instance `bodyCount`); `false` when the body region is full. */
  pushBody(
    x: number,
    y: number,
    z: number,
    t0: number,
    a0: number,
    a1: number,
    a2: number,
    a3: number,
  ): boolean;
  endBodies(): void;
  /** Write `count` ring instances sharing one origin, then live for `lifeS` from `nowS`. */
  burst(
    count: number,
    x: number,
    y: number,
    z: number,
    nowS: number,
    a0: number,
    a1: number,
    a2: number,
    a3: number,
    lifeS: number,
  ): void;
  /** Upload what changed and show the mesh when anything of it is live. */
  flush(nowS: number): void;
  /** Whether the mesh draws now. */
  readonly drawing: boolean;
}

const VERTEX_HEAD = /* glsl */ `
attribute vec4 aSeed;attribute vec4 aO;attribute vec4 aA;
uniform float uTime;
varying vec2 vUv;varying vec4 vS;varying vec4 vA;varying float vAge;varying float vT;varying float vZ;
`;

/** The fragment's view of the instance: shared by every kind. */
export const SKILL_VARYINGS = /* glsl */ `
varying vec2 vUv;varying vec4 vS;varying vec4 vA;varying float vAge;varying float vT;varying float vZ;uniform float uTime;uniform float uFlash;
`;

const CULL = "gl_Position=vec4(2.,2.,2.,1.);return;";

/**
 * Stretched view-aligned quad along the heading projected on the screen (never shorter than 0.4 of its length, so a bolt flying along the view still shows): `aA = (dirX, dirZ, scale, mode)`. `uSize` is its
 * length and width at scale 1, `uHead` the fraction of the length ahead of the origin's tail.
 */
const BODY_VERTEX = /* glsl */ `${VERTEX_HEAD}
uniform vec2 uSize;uniform float uHead;
void main(){vUv=uv;vS=aSeed;vA=aA;vAge=uTime-aO.w;vT=0.;
 if(aA.z<=0.){${CULL}}
 vec4 mv=viewMatrix*vec4(aO.xyz,1.);
 vec2 vd=(viewMatrix*vec4(aA.x,0.,aA.y,0.)).xy;float l2=length(vd);
 vec2 ax=l2>1e-3?vd/l2:vec2(0.,-1.);float stretch=max(l2,.4);
 vec2 ay=vec2(-ax.y,ax.x);
 mv.xy+=ax*(uv.x-uHead)*uSize.x*aA.z*stretch+ay*(uv.y-.5)*uSize.y*aA.z;
 vZ=mv.z;gl_Position=projectionMatrix*mv;}`;

/**
 * Billboard particles ballistic in the shader: `aA = (dirX, dirZ, scale, mode)`; mode 0 is a burst
 * from the origin, 1 a swarm following a body along its heading, 2 a ring front spreading to radius
 * `scale`, 3 embers orbiting the origin at radius `scale`. A mode 0 burst with a heading in `aA.xy`
 * throws along it (hit normal). `uP = (speed, gravity, drag, life)`, `uQ = (size0, size1, swirl, rise)`.
 */
const MOTES_VERTEX = /* glsl */ `${VERTEX_HEAD}
uniform vec4 uP;uniform vec4 uQ;
void main(){vUv=uv;vS=aSeed;vA=aA;
 float life=uP.w*(.55+.9*aSeed.w);float age=uTime-aO.w;float t=0.;
 float ang=aSeed.x*6.2831853;float el=.1+.9*aSeed.y;float cr=sqrt(max(1.-el*el,0.));
 vec3 dir=vec3(cos(ang)*cr,el,sin(ang)*cr);float sp=uP.x*(.35+.9*aSeed.z);
 if(aA.w<.5&&abs(aA.x)+abs(aA.y)>.01)dir=mix(dir,vec3(aA.x,.25,aA.y),.65);
 vec3 pos=aO.xyz;
 if(aA.w<.5){t=age/life;float k=max(uP.z,.001);
  pos+=dir*sp*aA.z*(1.-exp(-k*max(age,0.)))/k;pos.y+=uQ.w*age-.5*uP.y*age*age;}
 else if(aA.w<1.5){if(aO.w<-1000.){${CULL}}
  float ph=fract(uTime/life+aSeed.w);t=ph;age=ph*life;
  vec3 along=vec3(aA.x,0.,aA.y);vec3 side=vec3(-aA.y,0.,aA.x);float a2=ang+uTime*uQ.z*(.5+aSeed.z);
  pos+=-along*sp*ph*life*.5*aA.z+(side*cos(a2)+vec3(0.,1.,0.)*sin(a2))*uQ.w*(.3+.7*aSeed.y)*(.4+t);}
 else if(aA.w>2.5){if(aO.w<-1000.){${CULL}}
  float ph=fract(uTime*.55+aSeed.w);t=ph;age=ph*life;float a3=ang+uTime*uQ.z*(.6+.4*aSeed.y);
  pos+=vec3(cos(a3),0.,sin(a3))*aA.z*(.55+.45*aSeed.z)+vec3(0.,.15+ph*uQ.w,0.);}
 else{t=age/life;float R=aA.z*(1.-exp(-5.5*max(age,0.)));
  pos+=vec3(cos(ang),0.,sin(ang))*R*(.8+.25*aSeed.y)+dir*sp*max(age,0.)*.25;pos.y+=.15+uQ.w*max(age,0.)*(.4+aSeed.z);}
 vAge=age;vT=t;if(t<0.||t>=1.){${CULL}}
 pos.y=max(pos.y,aO.y+.04);
 vec4 mv=viewMatrix*vec4(pos,1.);float sz=mix(uQ.x,uQ.y,t);mv.xy+=position.xy*sz;vZ=mv.z;gl_Position=projectionMatrix*mv;}`;

/**
 * A flat quad on the ground: `aA = (a0, a1, radius, roll)`. `uExt` is `(half extent in radii, life
 * seconds)`; the fragment reads the ground position in radii as `(vUv - .5) * 2 * uExt.x`.
 */
const GROUND_VERTEX = /* glsl */ `${VERTEX_HEAD}
uniform vec2 uExt;
void main(){vUv=uv;vS=aSeed;vA=aA;vAge=uTime-aO.w;vT=vAge/uExt.y;
 if(vAge<0.||vT>=1.){${CULL}}
 float c=cos(aA.w),s=sin(aA.w);vec2 q=(uv-.5)*2.*uExt.x*aA.z;
 vec3 p=vec3(aO.x+q.x*c-q.y*s,aO.y+.04,aO.z+q.x*s+q.y*c);
 vec4 mv=viewMatrix*vec4(p,1.);vZ=mv.z;gl_Position=projectionMatrix*mv;}`;

/**
 * A camera-facing quad: `aA = (size, roll, radius, mode)`; mode 0 sits at the origin, mode 1 on a
 * ring of `radius` at a random angle that spreads out as the instance ages. `uP = (life, size0,
 * size1, rise)`.
 */
const BILLBOARD_VERTEX = /* glsl */ `${VERTEX_HEAD}
uniform vec4 uP;
void main(){vUv=uv;vS=aSeed;vA=aA;vAge=uTime-aO.w;vT=vAge/uP.x;
 if(vAge<0.||vT>=1.){${CULL}}
 vec3 pos=aO.xyz;
 if(aA.w>.5){float ang=aSeed.x*6.2831853;pos+=vec3(cos(ang),0.,sin(ang))*aA.z*(1.-exp(-6.*vAge));}
 pos.y+=uP.w*vAge;
 float c=cos(aA.y),s=sin(aA.y);vec2 q=vec2(c*position.x-s*position.y,s*position.x+c*position.y);
 vec4 mv=viewMatrix*vec4(pos,1.);float sz=mix(uP.y,uP.z,1.-pow(max(1.-vT,0.),3.))*aA.x;
 mv.xy+=q*sz;vZ=mv.z;gl_Position=projectionMatrix*mv;}`;

/** The layer kinds: their vertex shader and nothing else. */
export const SKILL_VERTEX = {
  body: BODY_VERTEX,
  motes: MOTES_VERTEX,
  ground: GROUND_VERTEX,
  billboard: BILLBOARD_VERTEX,
} as const;
export type SkillLayerKind = keyof typeof SKILL_VERTEX | "custom";

export interface LayerSpec {
  kind: SkillLayerKind;
  /** Ring instances (`capacity - bodyCap`) plus body instances. */
  capacity: number;
  bodyCap?: number;
  /** The vertex shader of a `custom` layer, which declares the instance attributes itself through {@link VERTEX_HEAD}'s names. */
  vertex?: string;
  /** The instanced geometry's base; a unit plane by default. */
  geometry?: BufferGeometry;
  uniforms?: Record<string, IUniform>;
  fragment: string;
  options?: UltMaterialOptions;
  /** Draw order: later layers draw over earlier ones. */
  order?: number;
}

/** The names a `custom` vertex shader starts from. */
export const SKILL_VERTEX_HEAD = VERTEX_HEAD;

/** What a builder reads. */
export interface SkillEnv {
  readonly def: SkillFxDef;
  readonly shared: SkillShared;
  readonly ramp: UltRamp;
  readonly lowTier: boolean;
  /** Add one layer: one draw call. */
  layer(spec: LayerSpec): InstLayer;
  /**
   * Ask the shared distortion pass for a small ring centred at `(x, y, z)`, born at `nowS`, spreading
   * at `speedMps` to `maxR` metres with strength `amt` (R-25.14's one shockwave: the latest request wins).
   */
  shock(
    x: number,
    y: number,
    z: number,
    nowS: number,
    maxR: number,
    speedMps: number,
    amt: number,
  ): void;
}

/** The effect one skill's cast gives the stage. */
export interface SkillCast {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Where the cast aims on the ground when it has a target, else the origin. */
  tx: number;
  tz: number;
  hasTarget: boolean;
  /** The skill is at its maximum level: draw its maximum-level look. */
  maxed: boolean;
  /** The cast's level-scaled radius, metres; `0` when the caller has none (D-652). */
  radiusM: number;
}

/** One hit of the skill on one target. */
export interface SkillHit {
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** The caster's position. */
  fromX: number;
  fromY: number;
  fromZ: number;
  /** The skill's last cast was at its maximum level. */
  maxed: boolean;
}

/** One built layered skill. */
export interface SkillFx {
  readonly layers: readonly InstLayer[];
  cast?(c: SkillCast, nowS: number): void;
  impact?(h: SkillHit, nowS: number): void;
  /** A projectile body this frame, at its own position and heading. */
  body?(x: number, y: number, z: number, yaw: number, nowS: number): void;
  /** Per frame, after the bodies: aura upkeep. */
  frame?(nowS: number, playerX: number, playerY: number, playerZ: number, reduced: boolean): void;
}

/** The registry's entry: the skill's builder. */
export interface SkillBuilder {
  readonly skillId: string;
  build(env: SkillEnv): SkillFx;
}

function createInstLayer(
  mesh: Mesh,
  geometry: InstancedBufferGeometry,
  capacity: number,
  bodyCap: number,
): InstLayer {
  const o = new Float32Array(capacity * 4);
  const a = new Float32Array(capacity * 4);
  for (let i = 0; i < capacity; i += 1) o[i * 4 + 3] = DEAD;
  const attrO = new InstancedBufferAttribute(o, 4).setUsage(DynamicDrawUsage);
  const attrA = new InstancedBufferAttribute(a, 4).setUsage(DynamicDrawUsage);
  geometry.setAttribute("aO", attrO);
  geometry.setAttribute("aA", attrA);
  let prevBodies = 0;
  let cursor = bodyCap;
  let dirty = false;
  const layer: InstLayer = {
    mesh,
    bodyCap,
    capacity,
    bodyCount: 0,
    liveUntil: -1,
    beginBodies(): void {
      layer.bodyCount = 0;
    },
    pushBody(x, y, z, t0, a0, a1, a2, a3): boolean {
      const i = layer.bodyCount;
      if (i >= bodyCap) return false;
      o[i * 4] = x;
      o[i * 4 + 1] = y;
      o[i * 4 + 2] = z;
      o[i * 4 + 3] = t0;
      a[i * 4] = a0;
      a[i * 4 + 1] = a1;
      a[i * 4 + 2] = a2;
      a[i * 4 + 3] = a3;
      layer.bodyCount = i + 1;
      dirty = true;
      return true;
    },
    endBodies(): void {
      for (let i = layer.bodyCount; i < prevBodies; i += 1) {
        o[i * 4 + 3] = DEAD;
        a[i * 4 + 2] = 0;
        dirty = true;
      }
      prevBodies = layer.bodyCount;
    },
    burst(count, x, y, z, nowS, a0, a1, a2, a3, lifeS): void {
      const ring = capacity - bodyCap;
      if (ring <= 0) return;
      const n = Math.min(count, ring);
      if (cursor + n > capacity) cursor = bodyCap;
      for (let k = 0; k < n; k += 1) {
        const i = cursor + k;
        o[i * 4] = x;
        o[i * 4 + 1] = y;
        o[i * 4 + 2] = z;
        o[i * 4 + 3] = nowS;
        a[i * 4] = a0;
        a[i * 4 + 1] = a1;
        a[i * 4 + 2] = a2;
        a[i * 4 + 3] = a3;
      }
      cursor += n;
      layer.liveUntil = Math.max(layer.liveUntil, nowS + lifeS);
      dirty = true;
    },
    flush(nowS): void {
      if (dirty) {
        attrO.needsUpdate = true;
        attrA.needsUpdate = true;
        dirty = false;
      }
      mesh.visible = layer.bodyCount > 0 || nowS < layer.liveUntil;
    },
    get drawing(): boolean {
      return mesh.visible;
    },
  };
  return layer;
}

/** The env builders get: layers are added to `layers`, `shock` writes `request`. */
export interface SkillShockRequest {
  active: boolean;
  x: number;
  y: number;
  z: number;
  t0: number;
  maxR: number;
  speed: number;
  amt: number;
}

export function createSkillEnv(
  def: SkillFxDef,
  shared: SkillShared,
  layers: SkillLayers,
  lowTier: boolean,
  request: SkillShockRequest,
  collected: InstLayer[],
): SkillEnv {
  const ramp = skillRamp(def.ramp);
  const env: SkillEnv = {
    def,
    shared,
    ramp,
    lowTier,
    layer(spec: LayerSpec): InstLayer {
      const bodyCap = spec.bodyCap ?? 0;
      const base = spec.geometry ?? new PlaneGeometry(1, 1);
      const geometry = instanced(
        base,
        spec.capacity,
        0x5eed + collected.length * 977 + def.skillId.length * 31,
      );
      if (spec.geometry === undefined) base.dispose();
      // A `custom` layer carries its own vertex shader; every other kind names one of SKILL_VERTEX's.
      const vertex = spec.vertex ?? SKILL_VERTEX[spec.kind as keyof typeof SKILL_VERTEX];
      const material: ShaderMaterial = ultMaterial(
        shared,
        ramp,
        `skill.${def.skillId}.${collected.length}`,
        { uTime: shared.uTime, uFlash: shared.uFlash, ...spec.uniforms },
        vertex,
        `${SKILL_VARYINGS}\n${spec.fragment}`,
        { premultiplied: true, ...spec.options },
      );
      const mesh = layers.add(geometry, material, spec.order ?? 5);
      const inst = createInstLayer(mesh, geometry, spec.capacity, bodyCap);
      collected.push(inst);
      return inst;
    },
    shock(x, y, z, nowS, maxR, speedMps, amt): void {
      request.active = true;
      request.x = x;
      request.y = y;
      request.z = z;
      request.t0 = nowS;
      request.maxR = maxR;
      request.speed = speedMps;
      request.amt = amt;
    },
  };
  return env;
}

/** Unit heading of `yaw` in the world's x and z (`sin`, `cos`: the cast's `+z` is yaw 0). */
export function heading(yaw: number, out: { x: number; z: number }): void {
  out.x = Math.sin(yaw);
  out.z = Math.cos(yaw);
}

/**
 * The fragment of a mote layer: a soft glow (`uF.z` 0), a diamond glint (1) or a bubble ring (2),
 * through the ramp from `uF.x` toward the hot core as it ages. `uF = (hotBias, gain, kind, fadePow)`.
 */
export const MOTE_FRAGMENT = /* glsl */ `
uniform vec4 uF;
void main(){vec2 q=(vUv-.5)*2.;float kind=uF.z;float d=kind>.5&&kind<1.5?abs(q.x)+abs(q.y):length(q);
 float core=pow(max(1.-d,0.),kind>.5&&kind<1.5?1.4:1.8);
 float ring=smoothstep(.24,0.,abs(d-.74))+.7*smoothstep(.28,0.,length(q-vec2(-.32,.32)));
 float a=(kind>1.5?ring:core)*pow(max(1.-vT,0.),uF.w);
 float hot=clamp(uF.x+.55*(1.-vT),0.,1.);
 gl_FragColor=vec4(ramp3(hot)*a*uF.y*softDepth(vZ,.4),0.);}`;

/** The uniforms of a mote layer: motion `p` (speed, gravity, drag, life), size `q` (size0, size1, swirl, rise), look `f`. */
export function moteUniforms(
  p: readonly [number, number, number, number],
  q: readonly [number, number, number, number],
  f: readonly [number, number, number, number],
): Record<string, IUniform> {
  return {
    uP: { value: new Vector4(...p) },
    uQ: { value: new Vector4(...q) },
    uF: { value: new Vector4(...f) },
  };
}
