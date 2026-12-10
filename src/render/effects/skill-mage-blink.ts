/**
 * `render/effects/skill-mage-blink` — the Mage's Blink (the dash on Left Shift): a lightning
 * teleport cue replacing the generic dash streaks for the Mage (`23` §6.1, R-28.10). L4, three.js.
 *
 * Four layers, one draw call each: a flash star at each end, a jagged crackling streak between
 * the two points, a ground ring (a lightning burst ring on arrival, a contracting ripple where the
 * Mage left) and arc sparks. It is a cue, not a skill: its record is flagged `cue` and the run
 * renderer casts it with the departure point as the origin and the arrival point as the target.
 */

import { Vector2, Vector4 } from "three";
import { DASH_CUE_S } from "./constants";
import {
  MOTE_FRAGMENT,
  SKILL_VERTEX_HEAD,
  moteUniforms,
  type SkillBuilder,
  type SkillCast,
  type SkillEnv,
  type SkillFx,
} from "./skill-kit";

const CUE_HEIGHT_M = 1;
const RING_LIFE_S = 0.55;
const FLASH_LIFE_S = 0.3;

/** The line between the points: `aO` is the departure, `aA.xyz` the arrival; a view-facing ribbon. */
const STREAK_VERTEX = /* glsl */ `${SKILL_VERTEX_HEAD}
void main(){vUv=uv;vS=aSeed;vA=aA;vAge=uTime-aO.w;vT=vAge/${DASH_CUE_S.toFixed(2)};
 if(vAge<0.||vT>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
 vec4 a=viewMatrix*vec4(aO.xyz,1.);vec4 b=viewMatrix*vec4(aA.xyz,1.);
 vec2 d=b.xy-a.xy;float l=length(d);vec2 ax=l>1e-4?d/l:vec2(1.,0.);vec2 ay=vec2(-ax.y,ax.x);
 vec4 mv=mix(a,b,uv.x);mv.xy+=ay*(uv.y-.5)*1.2;vZ=mv.z;gl_Position=projectionMatrix*mv;}`;

/** Two re-rolled lightning strands over a dark violet glow, bright white core, fading out. */
const STREAK_FRAGMENT = /* glsl */ `
void main(){float x=vUv.x;float y=(vUv.y-.5)*2.;float tt=floor(uTime*30.)+vS.x*50.;
 float env=sin(3.14159*clamp(x,0.,1.));
 float o1=(fbm(vec3(x*9.,tt*.37,vS.y*7.))-.5)*1.2*env;float d1=abs(y-o1);
 float o2=(fbm(vec3(x*13.+4.,tt*.51,vS.z*7.))-.5)*1.6*env;float d2=abs(y-o2);
 float core=exp(-d1*16.);float br=exp(-d2*20.)*.6;float glow=exp(-d1*4.);
 float f=1.-smoothstep(.2,1.,vT);
 vec3 rgb=ramp3(.5+.5*core)*(core+br)*2.2*f+uRim*glow*.4*f;
 gl_FragColor=vec4(rgb*softDepth(vZ,.5),clamp(glow*.5*f,0.,1.));}`;

/** A flash star: white-violet core and rays; a negative size marks the dimmer departure flash. */
const FLASH_FRAGMENT = /* glsl */ `
void main(){vec2 q=(vUv-.5)*2.;float r=length(q);float an=r>1e-4?atan(q.y,q.x):0.;
 float arr=vA.x>0.?1.:.55;float fall=max(1.-r,0.);
 float core=pow(max(1.-r,0.),2.5);
 float rays=pow(max(abs(cos(an*3.+vA.y*6.)),0.),14.)*pow(max(fall,0.),1.4)
  +pow(max(abs(cos(an*2.5+vA.y*3.)),0.),30.)*pow(max(fall,0.),1.1)*.7;
 float f=1.-smoothstep(0.,.9,vT);float sd=softDepth(vZ,.5);
 vec3 rgb=ramp3(.55+.45*core)*(core*1.8+rays*1.4)*f*arr;
 gl_FragColor=vec4(rgb*sd,clamp(core*.35,0.,1.)*f*sd);}`;

/** The ring: `vA.x` 0 bursts outward with arcing spokes (arrival), 1 contracts as a dim ripple (departure). */
const RING_FRAGMENT = /* glsl */ `
void main(){vec2 p=(vUv-.5)*2.*1.3;float r=length(p);float an=r>1e-4?atan(p.y,p.x):0.;
 float out_=vA.x<.5?1.:0.;
 float rr=out_>.5?1.-exp(-9.*vAge):.9*(1.-clamp(vT,0.,1.));
 float ring=smoothstep(.13,0.,abs(r-rr));
 float spokes=smoothstep(.72,1.,fbm(vec3(an*2.5,floor(uTime*24.),vS.x*9.)))*smoothstep(rr+.3,rr,r)*step(r,rr)*out_;
 float f=1.-smoothstep(.3,1.,vT);float k=mix(.5,1.,out_);
 vec3 rgb=ramp3(.5+.5*ring)*(ring*1.6+spokes*1.3)*f*k;
 float disc=smoothstep(rr,rr-.45,r)*.22*f*k;
 gl_FragColor=vec4(rgb+uRim*disc,clamp(disc+ring*.3*f*k,0.,1.));}`;

function blink(env: SkillEnv): SkillFx {
  const keep = env.lowTier ? 0.5 : 1;
  const sparkN = Math.max(4, Math.round(10 * keep));
  const flash = env.layer({
    kind: "billboard",
    capacity: 8,
    uniforms: { uP: { value: new Vector4(FLASH_LIFE_S, 1.2, 2.6, 0) } },
    fragment: FLASH_FRAGMENT,
    order: 8,
  });
  const streak = env.layer({
    kind: "custom",
    vertex: STREAK_VERTEX,
    capacity: 4,
    fragment: STREAK_FRAGMENT,
    order: 7,
  });
  const ring = env.layer({
    kind: "ground",
    capacity: 8,
    uniforms: { uExt: { value: new Vector2(1.3, RING_LIFE_S) } },
    fragment: RING_FRAGMENT,
    order: 1,
  });
  const sparks = env.layer({
    kind: "motes",
    capacity: 6 * sparkN,
    uniforms: moteUniforms([3.2, 5, 1.4, 0.55], [0.22, 0.03, 0, 0.3], [0.55, 2.4, 1, 1]),
    fragment: MOTE_FRAGMENT,
    order: 9,
  });
  let seed = 0;
  return {
    layers: [flash, streak, ring, sparks],
    cast(c: SkillCast, nowS: number): void {
      seed += 1;
      const roll = (seed * 2.399963) % 6.2831853;
      const y = c.y + CUE_HEIGHT_M;
      streak.burst(1, c.x, y, c.z, nowS, c.tx, y, c.tz, 0, DASH_CUE_S);
      flash.burst(1, c.tx, y, c.tz, nowS, 1.6, roll, 0, 0, FLASH_LIFE_S);
      flash.burst(1, c.x, y, c.z, nowS, -1, roll + 1, 0, 0, FLASH_LIFE_S);
      ring.burst(1, c.tx, c.y, c.tz, nowS, 0, 0, 1.7, roll, RING_LIFE_S);
      ring.burst(1, c.x, c.y, c.z, nowS, 1, 0, 1.3, roll, RING_LIFE_S);
      sparks.burst(sparkN, c.tx, y, c.tz, nowS, 0, 0, 1, 0, 0.6);
      sparks.burst(Math.round(sparkN * 0.6), c.x, y, c.z, nowS, 0, 0, 0.8, 0, 0.5);
    },
  };
}

/** Mage Blink (R-28.10): flash stars, a crackling streak, an arrival ring and a departure ripple, arc sparks. */
export const mageBlinkBuilder: SkillBuilder = { skillId: "mage_blink", build: blink };
