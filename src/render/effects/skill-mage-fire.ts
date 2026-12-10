/**
 * `render/effects/skill-mage-fire` — the Mage's two fire projectiles (`23` §6.1): Ember Mote and
 * Cinder Bolt. L4, three.js.
 *
 * Ember Mote: a hot flame-bud core inside a flickering teardrop shell, a swarm of embers
 * spiralling off it, and on a hit a baked flame puff, a burst of embers and a scorch speck.
 * Cinder Bolt: a dark rock core with lava cracks inside a smoke-and-ember trail, and on a hit a
 * baked smoke plume, sparks and a scorch ring. Every layer goes through the
 * Fire ramp and a premultiplied blend: the dark parts occlude, so the fire reads on bright ground.
 */

import { Vector2, Vector4 } from "three";
import { FLIP } from "./layer";
import {
  MOTE_FRAGMENT,
  moteUniforms,
  type SkillBuilder,
  type SkillCast,
  type SkillEnv,
  type SkillFx,
  type SkillHit,
} from "./skill-kit";

export const SMOKE_ROW = FLIP.smoke / 8;
const FLAME_ROW = FLIP.flame / 8;

/** Shared by the two bolts: the head circle's frame in the stretched quad, in head radii. */
export const BODY_FRAME = /* glsl */ `
uniform vec2 uSize;uniform float uHead;uniform float uR0;
vec2 bodyP(){return vec2((vUv.x-uHead)*uSize.x,(vUv.y-.5)*uSize.y)/uR0;}
`;

/** Ember Mote's body: the flame-bud, a teardrop eroded by scrolled noise. */
const BUD_FRAGMENT = /* glsl */ `${BODY_FRAME}
void main(){vec2 p=bodyP();float tail=uHead*uSize.x/uR0;float t=uTime+vS.x*10.;float x=p.x;
 float w=x>0.?sqrt(max(1.-x*x,0.)):pow(max(1.+x/tail,0.),.8);
 float n=fbm(vec3(x*.7+t*5.,p.y*1.3,t*1.3));
 float edge=w*(.7+.55*n);
 float inside=clamp(1.-abs(p.y)/max(edge,1e-3),0.,1.)*step(x,1.);
 float along=x<0.?clamp(1.+x/tail,0.,1.):1.;
 float v=inside*(.2+.8*along);
 float vv=clamp(v*.85+smoothstep(.55,1.,inside)*smoothstep(.35,1.,along)*.5,0.,1.);
 float cov=smoothstep(.04,.32,v);
 float sd=softDepth(vZ,.5);
 float core=pow(max(1.-length(p)/.62,0.),2.)*1.1;
 float rimBand=cov*(1.-smoothstep(.3,.6,inside));
 vec3 rgb=ramp3(vv)*cov*(1.-.65*rimBand)+uRim*rimBand*.4+ramp3(1.)*core;
 gl_FragColor=vec4(rgb*sd,clamp(cov*(.92-.55*smoothstep(.4,.9,vv))+rimBand*.45,0.,1.)*sd);}`;

/** A scorch speck: dark soot with a glowing crackle that cools. */
const SPECK_FRAGMENT = /* glsl */ `
void main(){vec2 p=(vUv-.5)*2.;float r=length(p);float n=fbm(vec3(p*3.,vS.x*9.));
 float disc=smoothstep(.95,.35,r+.35*n);float life=1.-smoothstep(.5,1.,vT);
 float glow=disc*(1.-smoothstep(0.,.4,vT))*smoothstep(.45,.9,fbm(vec3(p*6.,1.+vS.y)));
 vec3 rgb=uRim*disc*.4*life+ramp3(.5+.5*glow)*glow*1.2;
 gl_FragColor=vec4(rgb,disc*.6*life);}`;

/** Cinder Bolt's body: a dark lava-cracked core in a smoke trail with embers racing through it. */
const BOLT_FRAGMENT = /* glsl */ `${BODY_FRAME}
void main(){vec2 p=bodyP();float tail=uHead*uSize.x/uR0;float x=p.x;float rc=length(vec2(p.x*.55,p.y));
 float disc=1.-smoothstep(.78,1.,rc);float rimBand=smoothstep(.55,.8,rc)*disc;
 float sa=uTime*5.+vS.x*6.;vec2 cp=vec2(p.x*cos(sa)-p.y*sin(sa)*.6,p.x*sin(sa)*.6+p.y*cos(sa));
 vec2 vv=voronoiEdge(cp*2.4+vS.x*5.);float crack=1.-smoothstep(0.,.2,vv.y);
 float lava=crack*(1.-smoothstep(.7,1.,rc));
 float along=clamp(-x/tail,0.,1.);float wid=mix(.9,2.0,along);
 float n=fbm(vec3(x*.45+uTime*3.,p.y*.9,uTime*.7+vS.x));
 float sm=clamp(1.-abs(p.y)/(wid*(.5+.8*n)),0.,1.)*(1.-along)*step(x,0.);
 float em=smoothstep(.68,.92,fbm(vec3(x*1.4+uTime*9.,p.y*2.5,3.+vS.x)))*sm;
 float halo=pow(max(1.-rc/1.5,0.),2.);float sd=softDepth(vZ,.5);
 float tip=pow(max(1.-length(vec2(p.x-1.1,p.y*1.4)),0.),1.5);
 vec3 core=mix(ramp3(.12)*.45,uRim*.5,rimBand)+ramp3(.75)*lava*2.2+ramp3(1.)*tip*1.6;
 vec3 rgb=uRim*sm*.55+ramp3(.5+.45*em)*em*1.8+core*disc+ramp3(.75)*halo*.5;
 gl_FragColor=vec4(rgb*sd,clamp(sm*.7+disc,0.,1.)*sd);}`;

/**
 * The Mage fire bolts' puff: saturated orange flame under dark curling smoke. `vA.z` flags a smoke-only
 * wisp (dropped along the flight path or rising off the hit).
 */
const EMBER_PLUME_FRAGMENT = /* glsl */ `
uniform float uRowSmoke;uniform float uRowFlame;
void main(){float w=clamp(vA.z,0.,1.);
 float nz=fbm(vec3((vUv-.5)*3.+vS.x*7.,uTime*.4));
 float puff=smoothstep(1.,.15,length((vUv-.5)*2.)+.5*(nz-.5));
 float cs=mix(flipCover(vUv,uRowSmoke,vT),puff,step(.5,w));float cf=flipCover(vUv,uRowFlame,min(vT*1.6,1.));
 float fire=cf*(1.-smoothstep(0.,.55,vT))*(1.-w);float sd=mix(softDepth(vZ,1.),1.,w);
 float smk=clamp(cs*2.2,0.,1.)*(1.-smoothstep(.35,1.,vT))*mix(1.,.8,w);
 float flash=pow(max(1.-length((vUv-.5)*2.2),0.),2.)*(1.-smoothstep(0.,.18,vT))*(1.-w);
 vec3 rgb=uRim*smk*.3+ramp3(.2+.4*cf)*fire*1.9+ramp3(1.)*flash*2.;
 gl_FragColor=vec4(rgb*sd,clamp(smk*.88+fire*.6,0.,1.)*sd);}`;

/** The scorch ring: soot disc, an expanding hot ring that cools. */
const SCORCH_RING_FRAGMENT = /* glsl */ `
void main(){vec2 p=(vUv-.5)*2.;float r=length(p);float n=fbm(vec3(p*2.5,vS.x*7.));
 float e=1.-exp(-9.*vAge);float rr=.15+.8*e;
 float ring=smoothstep(.16,0.,abs(r-rr))*(1.-smoothstep(0.,.5,vT));
 float disc=smoothstep(.95,.4,r+.3*n)*(1.-smoothstep(.55,1.,vT));
 vec3 rgb=uRim*disc*.45+ramp3(.55+.45*ring)*ring*1.4;
 gl_FragColor=vec4(rgb,disc*.6);}`;

export function boltFx(
  env: SkillEnv,
  look: {
    /** The mote look: hot bias, gain, kind (0 glow, 1 diamond, 2 bubble), fade power. */
    moteLook?: readonly [number, number, number, number];
    length: number;
    width: number;
    head: number;
    r0: number;
    fragment: string;
    motion: readonly [number, number, number, number];
    size: readonly [number, number, number, number];
    trailKeep: number;
    /** Seconds between smoke wisps and falling sparks dropped along the flight path; 0 drops none. */
    pathTrailS?: number;
    burstCount: number;
    burstMotion: readonly [number, number, number, number];
    burstSize: readonly [number, number, number, number];
    plume: string;
    plumeSize: readonly [number, number, number, number];
    plumeUniforms: Record<string, { value: number }>;
    groundFragment: string;
    groundRadius: number;
    groundLife: number;
  },
): SkillFx {
  const bodies = env.def.bodiesMax;
  const keep = env.lowTier ? 0.5 : 1;
  const trailPer = Math.max(1, Math.round(look.trailKeep * keep));
  const burstN = Math.max(2, Math.round(look.burstCount * keep));
  const bolt = env.layer({
    kind: "body",
    capacity: bodies,
    bodyCap: bodies,
    uniforms: {
      uSize: { value: new Vector2(look.length, look.width) },
      uHead: { value: look.head },
      uR0: { value: look.r0 },
    },
    fragment: look.fragment,
    order: 6,
  });
  const motes = env.layer({
    kind: "motes",
    capacity: bodies * trailPer,
    bodyCap: bodies * trailPer,
    uniforms: moteUniforms(look.motion, look.size, look.moteLook ?? [0.5, 1.9, 0, 1.2]),
    fragment: MOTE_FRAGMENT,
    order: 7,
  });
  const burstMotes = env.layer({
    kind: "motes",
    capacity: 14 * burstN + 40,
    uniforms: moteUniforms(look.burstMotion, look.burstSize, look.moteLook ?? [0.55, 2.2, 0, 1]),
    fragment: MOTE_FRAGMENT,
    order: 7,
  });
  const plume = env.layer({
    kind: "billboard",
    capacity: 40,
    uniforms: { uP: { value: new Vector4(...look.plumeSize) }, ...look.plumeUniforms },
    fragment: look.plume,
    order: 6,
  });
  const ground = env.layer({
    kind: "ground",
    capacity: 10,
    uniforms: { uExt: { value: new Vector2(1, look.groundLife) } },
    fragment: look.groundFragment,
    order: 1,
  });
  let seed = 0;
  const pathS = look.pathTrailS ?? 0;
  const lastDrop = new Float32Array(env.def.bodiesMax).fill(-1e4);
  let slot = 0;
  return {
    layers: [bolt, motes, burstMotes, plume, ground],
    body(x, y, z, yaw, nowS): void {
      const sx = Math.sin(yaw);
      const sz = Math.cos(yaw);
      bolt.pushBody(x, y, z, nowS, sx, sz, 1, 0);
      for (let k = 0; k < trailPer; k += 1) motes.pushBody(x, y, z, 0, sx, sz, 1, 1);
      if (pathS > 0 && slot < lastDrop.length) {
        const last = lastDrop[slot]!;
        if (nowS - last >= pathS || nowS < last) {
          lastDrop[slot] = nowS;
          seed += 1;
          plume.burst(
            1,
            x - sx * 0.7,
            y,
            z - sz * 0.7,
            nowS,
            0.5,
            seed * 2.399963,
            1,
            0,
            look.plumeSize[0],
          );
          burstMotes.burst(1, x, y, z, nowS, 0, 0, 0.5, 0, look.burstMotion[3]);
        }
        slot += 1;
      }
    },
    frame(): void {
      slot = 0;
    },
    cast(c: SkillCast, nowS: number): void {
      burstMotes.burst(
        Math.min(5, burstN),
        c.x + Math.sin(c.yaw) * 0.6,
        c.y + 1.1,
        c.z + Math.cos(c.yaw) * 0.6,
        nowS,
        0,
        0,
        0.5,
        0,
        0.8,
      );
    },
    impact(h: SkillHit, nowS: number): void {
      seed += 1;
      const roll = (seed * 2.399963) % 6.2831853;
      plume.burst(1, h.x, h.y + 1.2, h.z, nowS, 1, roll, 0, 0, look.plumeSize[0]);
      if (pathS > 0)
        plume.burst(1, h.x, h.y + 1.1, h.z, nowS, 1.3, roll + 1, 1, 0, look.plumeSize[0]);
      burstMotes.burst(
        burstN,
        h.x,
        h.y + 0.9,
        h.z,
        nowS,
        Math.sin(h.yaw),
        Math.cos(h.yaw),
        1,
        0,
        look.burstMotion[3] * 1.5,
      );
      ground.burst(1, h.x, h.y, h.z, nowS, 0, 0, look.groundRadius, roll, look.groundLife);
    },
  };
}

/** Ember Mote (`23` §6.1): hot flame-bud, teardrop shell, embers, flame puff, scorch speck. */
export const emberMoteBuilder: SkillBuilder = {
  skillId: "ember_mote",
  build: (env) =>
    boltFx(env, {
      length: 2.2,
      width: 1.1,
      head: 0.78,
      r0: 0.32,
      fragment: BUD_FRAGMENT,
      motion: [1.6, 0, 1, 0.6],
      size: [0.24, 0.04, 6, 0.3],
      trailKeep: 6,
      pathTrailS: 0.05,
      moteLook: [0.1, 1.8, 0, 1],
      burstCount: 14,
      burstMotion: [3.4, 4, 1.4, 0.7],
      burstSize: [0.3, 0.05, 0, 0.5],
      plume: EMBER_PLUME_FRAGMENT,
      plumeSize: [0.8, 1.5, 2.8, 0.6],
      plumeUniforms: { uRowSmoke: { value: SMOKE_ROW }, uRowFlame: { value: FLAME_ROW } },
      groundFragment: SPECK_FRAGMENT,
      groundRadius: 0.5,
      groundLife: 1.6,
    }),
};

/** Cinder Bolt (`23` §6.1): dark lava-cracked core, smoke-and-ember trail, smoke plume, scorch ring. */
export const cinderBoltBuilder: SkillBuilder = {
  skillId: "cinder_bolt",
  build: (env) =>
    boltFx(env, {
      length: 4.6,
      width: 1.2,
      head: 0.86,
      r0: 0.34,
      fragment: BOLT_FRAGMENT,
      motion: [2.6, 1.5, 0.8, 0.7],
      size: [0.2, 0.03, 5, 0.34],
      trailKeep: 5,
      pathTrailS: 0.04,
      moteLook: [0.1, 1.8, 0, 1],
      burstCount: 10,
      burstMotion: [7, 9, 1.2, 0.55],
      burstSize: [0.28, 0.05, 0, 0.5],
      plume: EMBER_PLUME_FRAGMENT,
      plumeSize: [0.8, 1.2, 2.2, 0.5],
      plumeUniforms: { uRowSmoke: { value: SMOKE_ROW }, uRowFlame: { value: FLAME_ROW } },
      groundFragment: SCORCH_RING_FRAGMENT,
      groundRadius: 0.9,
      groundLife: 2,
    }),
};
