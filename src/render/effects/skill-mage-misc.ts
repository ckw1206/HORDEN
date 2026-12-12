/**
 * `render/effects/skill-mage-misc` — the Mage's other normal skills (`23` §6.1): Voltaic Arc, Flame
 * Nova, Creeping Blight and the Inferno Maelstrom evolution. L4, three.js.
 *
 * All are compact: a few layers, few particles, no screen-wide distortion (the ultimates are the
 * spectacle). Footprints that are gameplay (the nova's ring, the maelstrom's radius) are read from the
 * ability record, never authored here.
 */

import { ABILITY_DEFS } from "@/content/abilities";
import {
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Vector2,
} from "three";
import { BODY_FRAME, SMOKE_ROW, boltFx } from "./skill-mage-fire";
import {
  MOTE_FRAGMENT,
  SKILL_VERTEX_HEAD,
  moteUniforms,
  type SkillBuilder,
  type SkillCast,
  type SkillEnv,
  type SkillFx,
  type SkillHit,
} from "./skill-kit";

const recordOf = (id: string) => ABILITY_DEFS.find((d) => d.id === id)!;

// ---------------------------------------------------------------- Voltaic Arc

const STRANDS = 3;
const SEGS = 20;

/** A ribbon bundle: three strands of `SEGS` segments; `position = (along, side, strand)`. */
export function ribbonBundle(): BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k < STRANDS; k += 1) {
    const base = pos.length / 3;
    for (let i = 0; i <= SEGS; i += 1) {
      pos.push(i / SEGS, -1, k, i / SEGS, 1, k);
      if (i < SEGS) {
        const a = base + i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  return g;
}

export const ARC_LIFE_S = 0.26;

/**
 * The jagged strand: `aO` is the start, `aA.xyz` the end; the jag re-rolls ~28 times a second.
 * `life` seconds, `width` and `fork` the half-widths of the main and side strands, `jag` the cap on the jag in metres.
 */
export const arcVertex = (
  life: number,
  width: number,
  fork: number,
  jag: number,
): string => /* glsl */ `${SKILL_VERTEX_HEAD}varying float vSide;varying float vStrand;varying float vAlong;
void main(){vUv=uv;vS=aSeed;vA=aA;vAge=uTime-aO.w;vT=vAge/${life.toFixed(2)};vSide=position.y;vStrand=position.z;vAlong=position.x;
 if(vAge<0.||vT>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
 vec3 A=aO.xyz;vec3 d=aA.xyz-A;float len=length(d);vec3 f=len>1e-3?d/len:vec3(0.,0.,1.);
 vec3 n1=cross(f,vec3(0.,1.,0.));float l1=length(n1);n1=l1>1e-4?n1/l1:vec3(1.,0.,0.);vec3 n2=cross(f,n1);
 float s=position.x;float k=position.z;float roll=floor(uTime*28.);
 float j1=(vnoise(vec3(s*12.,k*7.+aSeed.x*10.,roll))-.5)*2.;float j2=(vnoise(vec3(s*12.+9.,k*7.+aSeed.y*10.,roll))-.5)*2.;
 float amp=min(len*.07,${jag.toFixed(2)})*sin(3.14159*s)*(k<.5?1.:1.4);
 vec3 off=n1*j1*amp+n2*j2*amp;
 if(k>.5){float sf=clamp((s-.35)/.65,0.,1.);off+=(n1*(k<1.5?1.:-1.)+n2*.6)*sf*sf*len*.1;}
 vec3 p=A+d*s+off;vec3 toCam=cameraPosition-p;vec3 side=cross(f,toCam);float sl=length(side);side=sl>1e-4?side/sl:vec3(0.,1.,0.);
 float w=(k<.5?${width.toFixed(3)}:${fork.toFixed(3)});p+=side*position.y*w;
 vec4 mv=viewMatrix*vec4(p,1.);vZ=mv.z;gl_Position=projectionMatrix*mv;}`;

const ARC_VERTEX = arcVertex(ARC_LIFE_S, 0.07, 0.035, 0.45);

export const ARC_FRAGMENT = /* glsl */ `varying float vSide;varying float vStrand;varying float vAlong;
void main(){float core=1.-abs(vSide);
 float t=vT;float env=t<.2?1.:(t<.35?.25:(t<.5?1.:1.-smoothstep(.5,1.,t)));
 env*=.85+.15*sin(uTime*90.+vS.x*20.);
 float fork=vStrand>.5?smoothstep(.3,.45,vAlong)*(1.-.5*vAlong):1.;
 float glow=pow(max(core,0.),1.6);float hot=pow(max(core,0.),5.);
 float fil=pow(max(core,0.),12.);
 vec3 rgb=ramp3(.45+.4*core)*glow*env*fork+ramp3(1.)*(hot*1.6+fil*1.4)*env*fork*uFlash;
 gl_FragColor=vec4(rgb+uRim*glow*.3*env*fork,clamp(glow*.4*env*fork,0.,1.));}`;

/** The electric burn: branching voltage scars with a dark scorch disc. */
const BURN_FRAGMENT = /* glsl */ `
void main(){vec2 p=(vUv-.5)*2.;float r=length(p);vec2 vv=voronoiEdge(p*3.2+vS.x*9.);
 float crack=1.-smoothstep(0.,.12,vv.y);float mask=smoothstep(1.,.15,r+.4*fbm(vec3(p*2.,vS.y)));
 float life=1.-smoothstep(.5,1.,vT);float glow=crack*mask*(1.-smoothstep(0.,.45,vT));
 float disc=smoothstep(.9,.2,r+.2*fbm(vec3(p*3.,1.)))*life;
 gl_FragColor=vec4(uRim*disc*.5+ramp3(.6+.4*crack)*(glow*1.4+crack*mask*.25*life),disc*.5);}`;

function voltaicArc(env: SkillEnv): SkillFx {
  const chain = recordOf("voltaic_arc");
  const forkLen = Math.min(chain.chainRangeM * 0.3, 1.5);
  const trailSparks = env.lowTier ? 2 : 4;
  const bolt = env.layer({
    kind: "custom",
    vertex: ARC_VERTEX,
    geometry: ribbonBundle(),
    capacity: 20,
    fragment: ARC_FRAGMENT,
    order: 8,
  });
  const sparks = env.layer({
    kind: "motes",
    capacity: 110,
    uniforms: moteUniforms([4.5, 8, 1.4, 0.35], [0.1, 0.02, 0, 0], [0.7, 2.4, 0, 1]),
    fragment: MOTE_FRAGMENT,
    order: 8,
  });
  const burn = env.layer({
    kind: "ground",
    capacity: 10,
    uniforms: { uExt: { value: new Vector2(1, 1.2) } },
    fragment: BURN_FRAGMENT,
    order: 1,
  });
  let lastX = 0;
  let lastY = 0;
  let lastZ = 0;
  let lastT = -10;
  let n = 0;
  return {
    layers: [bolt, sparks, burn],
    impact(h: SkillHit, nowS: number): void {
      n += 1;
      // The chain's first arc leaves the caster's hand; each next one leaves the target before it.
      const chained = nowS - lastT < 0.3;
      const ax = chained ? lastX : h.fromX;
      const ay = chained ? lastY : h.fromY + 1.3;
      const az = chained ? lastZ : h.fromZ;
      bolt.burst(1, ax, ay, az, nowS, h.x, h.y + 1, h.z, 0, ARC_LIFE_S);
      // Electric sparks along the arc's path, a short fork off the struck body, and the hit's own sparks.
      for (let k = 1; k <= trailSparks; k += 1) {
        const f = k / (trailSparks + 1);
        sparks.burst(
          1,
          ax + (h.x - ax) * f,
          ay + (h.y + 1 - ay) * f,
          az + (h.z - az) * f,
          nowS,
          0,
          0,
          0.6,
          0,
          0.35,
        );
      }
      const roll = n * 2.399963;
      bolt.burst(
        1,
        h.x,
        h.y + 1,
        h.z,
        nowS,
        h.x + Math.cos(roll) * forkLen,
        h.y + 0.4,
        h.z + Math.sin(roll) * forkLen,
        0,
        ARC_LIFE_S,
      );
      sparks.burst(env.lowTier ? 4 : 8, h.x, h.y + 1, h.z, nowS, 0, 0, 1, 0, 0.5);
      burn.burst(1, h.x, h.y, h.z, nowS, 0, 0, 0.7, n * 2.4, 1.2);
      lastX = h.x;
      lastY = h.y + 1;
      lastZ = h.z;
      lastT = nowS;
    },
  };
}

// ----------------------------------------------------------------- Flame Nova

/** The ring front reaches the radius on the tick the sim applies the burst (R-5.19). */
const NOVA_TRAVEL_S = Math.max(recordOf("flame_nova").impactDelayS ?? 0, 0.05);

/** The flame wall: an open cylinder racing out to the record's radius, noise scrolled upward. */
const WALL_VERTEX = /* glsl */ `${SKILL_VERTEX_HEAD}varying vec3 vP;varying vec3 vN;varying float vH;
void main(){vUv=uv;vS=aSeed;vA=aA;vAge=uTime-aO.w;vT=vAge/.5;
 if(vAge<0.||vT>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
 float e=1.-pow(max(1.-clamp(vAge/${NOVA_TRAVEL_S.toFixed(2)},0.,1.),0.),3.);float R=aA.z*e;
 float h=2.1*(1.-.35*e);vec3 p=vec3(position.x*R,position.y*h,position.z*R);p+=aO.xyz;
 vH=position.y;vN=normalize(vec3(position.x,.001,position.z)+vec3(1e-4,0.,0.));vP=p;
 vec4 mv=viewMatrix*vec4(p,1.);vZ=mv.z;gl_Position=projectionMatrix*mv;}`;

const WALL_FRAGMENT = /* glsl */ `varying vec3 vP;varying vec3 vN;varying float vH;
void main(){float n=fbm(vec3(vUv.x*22.,vH*3.-uTime*7.,vS.x));
 float v=clamp((n*1.6-vH*.55)*(1.-smoothstep(.4,1.,vT))+.12,0.,1.);
 vec3 toCam=cameraPosition-vP;float cl=length(toCam);float fres=.6+.4*pow(max(dot(vN,cl>1e-4?toCam/cl:vN),0.)*.5+.5,1.2);
 float a=smoothstep(.05,.4,v)*fres*softDepth(vZ,.6)*(1.-vH*.3);
 float hotEdge=pow(max(1.-vH,0.),6.)*smoothstep(.2,.7,n);
 gl_FragColor=vec4(ramp3(min(v,.8))*a*1.4+uRim*a*.55+ramp3(1.)*hotEdge*a,clamp(a*(.95-.4*smoothstep(.45,.9,v)),0.,1.));}`;

/** How long the nova's ground flames burn, seconds: the sim's linger zone (D-651). */
const NOVA_LINGER_S = recordOf("flame_nova").areaDurationS;
/** The ring and scorch phase of the front, seconds. */
const NOVA_RING_S = 1.2;

/**
 * The nova's ground layer, one mesh for two instance kinds (`vA.x` 0 or 1) so the skill stays at three
 * draw calls: the hot ring front racing to the radius then a short scorch, and the lingering ground
 * flames (D-651) whose tongues flicker across the disc for the zone's whole life and die back at the end.
 */
const NOVA_RING_FRAGMENT = /* glsl */ `
void main(){vec2 p=(vUv-.5)*2.*1.15;float r=length(p);
 if(vA.x>.5){
  float n=fbm(vec3(p*4.2,uTime*1.7+vS.x*5.));
  float fade=smoothstep(0.,.07,vT)*(1.-smoothstep(.72,1.,vT));
  float disc=smoothstep(1.,.8,r);
  float tongue=smoothstep(.44,.78,n+.24*disc-.3*r)*disc;
  float edge=smoothstep(.16,0.,abs(r-.9))*(.55+.45*n);
  float glow=tongue*(.55+.45*sin(uTime*9.+n*6.));
  gl_FragColor=vec4((ramp3(.3+.55*tongue)*(tongue*1.15+glow*.4)+uRim*(edge*.8+disc*.14))*fade,clamp(max(tongue*.85,edge*.7)*fade,0.,1.));
  return;}
 float tr=vAge/${NOVA_RING_S.toFixed(2)};float n=fbm(vec3(p*3.,vS.x*5.));
 float e=1.-pow(max(1.-clamp(vAge/${NOVA_TRAVEL_S.toFixed(2)},0.,1.),0.),3.);
 float front=smoothstep(.2,0.,abs(r-e))*(1.-smoothstep(.2,.7,tr));
 float disc=smoothstep(e+.02,e-.1,r)*smoothstep(.3,.9,.5+n)*(1.-smoothstep(.45,1.,tr));
 float cr=1.-smoothstep(0.,.12,voronoiEdge(p*5.+vS.x*7.).y);
 gl_FragColor=vec4(uRim*disc*.5+ramp3(.55+.45*front)*front*1.6+ramp3(1.)*pow(max(front,0.),3.)*1.6+ramp3(.7)*cr*disc*(1.-smoothstep(0.,.5,tr))*.9,clamp(disc*.6+front*.4,0.,1.));}`;

function flameNova(env: SkillEnv): SkillFx {
  const baseRadius = recordOf("flame_nova").radiusM;
  const wall = env.layer({
    kind: "custom",
    vertex: WALL_VERTEX,
    geometry: new CylinderGeometry(1, 1, 1, 56, 4, true).translate(0, 0.5, 0),
    capacity: 3,
    fragment: WALL_FRAGMENT,
    options: { side: DoubleSide },
    order: 6,
  });
  const ring = env.layer({
    kind: "ground",
    capacity: 6,
    uniforms: { uExt: { value: new Vector2(1.15, NOVA_LINGER_S) } },
    fragment: NOVA_RING_FRAGMENT,
    // The ground quad's uv winding faces down, so a front-face-only quad never drew (D-651).
    options: { side: DoubleSide },
    order: 1,
  });
  const keep = env.lowTier ? 0.5 : 1;
  const emberN = Math.round(16 * keep);
  const embers = env.layer({
    kind: "motes",
    capacity: 3 * emberN + 40,
    uniforms: moteUniforms([2.2, 0, 1.2, 0.8], [0.14, 0.02, 0, 0.9], [0.5, 2, 0, 1.1]),
    fragment: MOTE_FRAGMENT,
    order: 7,
  });
  return {
    layers: [wall, ring, embers],
    cast(c: SkillCast, nowS: number): void {
      const radius = c.radiusM > 0 ? c.radiusM : baseRadius;
      wall.burst(1, c.x, c.y, c.z, nowS, 0, 0, radius, 0, 0.5);
      ring.burst(1, c.x, c.y, c.z, nowS, 0, 0, radius, 0, NOVA_RING_S);
      // D-651: the flames that stay, from the impact for the zone's life, with embers rising off them.
      ring.burst(1, c.x, c.y, c.z, nowS + NOVA_TRAVEL_S, 1, 0, radius, 0, NOVA_LINGER_S);
      embers.burst(emberN, c.x, c.y, c.z, nowS, 0, 0, radius * 0.5, 2, 0.8);
    },
    impact(h: SkillHit, nowS: number): void {
      embers.burst(3, h.x, h.y + 0.6, h.z, nowS, 0, 0, 0.5, 0, 0.6);
    },
  };
}

// ------------------------------------------------------------ Inferno Maelstrom

const VORTEX_VERTEX = /* glsl */ `${SKILL_VERTEX_HEAD}varying vec3 vP;varying vec3 vN;varying float vH;
void main(){vUv=uv;vS=aSeed;vA=aA;vAge=uTime-aO.w;vT=0.;
 if(aA.z<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
 vec3 p=vec3(position.x,position.y*2.1,position.z)*aA.z;p+=aO.xyz;vH=position.y;
 vN=normalize(vec3(position.x,.001,position.z)+vec3(1e-4,0.,0.));vP=p;
 vec4 mv=viewMatrix*vec4(p,1.);vZ=mv.z;gl_Position=projectionMatrix*mv;}`;

/** The flame vortex: two counter-rotating helical flow shells (`aA.x` is the fade, `aA.y` the spin sign). */
const VORTEX_FRAGMENT = /* glsl */ `varying vec3 vP;varying vec3 vN;varying float vH;
void main(){float n=fbm(vec3(vUv.x*5.+vH*3.*vA.y+uTime*3.*vA.y,vH*2.5-uTime*2.5,vS.x));
 float v=clamp(n*1.5-vH*.8,0.,1.);vec3 toCam=cameraPosition-vP;float cl=length(toCam);
 float fres=pow(max(dot(vN,cl>1e-4?toCam/cl:vN),0.)*.5+.5,1.1);
 float a=smoothstep(.08,.4,v)*fres*softDepth(vZ,.6)*(1.-vH*.4)*vA.x;
 float hx=abs(fract(vUv.x*3.+vH*2.*vA.y-uTime*.8*vA.y)-.5);float helix=smoothstep(.2,.1,hx)*(1.-vH*.5);
 gl_FragColor=vec4(ramp3(.2+.7*smoothstep(.4,.95,v))*a*smoothstep(.35,.9,v)*1.2+uRim*a*.9+ramp3(1.)*helix*a*.9,clamp(a*1.1,0.,1.));}`;

/** The reach ring at the record's radius, with embers circling it. */
const AURA_RING_FRAGMENT = /* glsl */ `
void main(){vec2 p=(vUv-.5)*2.*1.1;float r=length(p);float an=r>1e-4?atan(p.y,p.x):0.;
 float band=smoothstep(.1,0.,abs(r-.96));
 float fleck=smoothstep(.55,.9,fbm(vec3(cos(an)*4.,sin(an)*4.,uTime*1.5)))*band;
 float fade=vA.x*smoothstep(0.,.3,vAge);
 float scorch=smoothstep(1.,.35,r)*.22;
 gl_FragColor=vec4((ramp3(.35+.5*fleck)*(band*.9+fleck*2.)+uRim*(band*.5+scorch))*fade,clamp(band*.8+scorch,0.,1.)*fade);}`;

/** Embers circling the Mage while the aura lasts (a body-region mote swarm, mode 3). */
const ORBIT_EMBERS = 12;

function infernoMaelstrom(env: SkillEnv): SkillFx {
  const def = recordOf("inferno_maelstrom");
  const radius = def.radiusM;
  const dur = def.areaDurationS;
  const vortex = env.layer({
    kind: "custom",
    vertex: VORTEX_VERTEX,
    geometry: new CylinderGeometry(1, 0.45, 1, 36, 5, true).translate(0, 0.5, 0),
    capacity: 2,
    bodyCap: 2,
    fragment: VORTEX_FRAGMENT,
    options: { side: DoubleSide },
    order: 6,
  });
  const ring = env.layer({
    kind: "ground",
    capacity: 1,
    bodyCap: 1,
    uniforms: { uExt: { value: new Vector2(1.1, 1e5) } },
    fragment: AURA_RING_FRAGMENT,
    order: 1,
  });
  const embers = env.layer({
    kind: "motes",
    capacity: 40 + ORBIT_EMBERS,
    bodyCap: ORBIT_EMBERS,
    uniforms: moteUniforms([2.4, 0, 1.2, 0.5], [0.24, 0.05, 0, 0.8], [0.5, 2, 0, 1.1]),
    fragment: MOTE_FRAGMENT,
    order: 7,
  });
  const orbitN = env.lowTier ? ORBIT_EMBERS / 2 : ORBIT_EMBERS;
  let until = -1;
  let since = 0;
  return {
    layers: [vortex, ring, embers],
    cast(_c: SkillCast, nowS: number): void {
      if (nowS >= until) since = nowS;
      until = nowS + dur;
    },
    impact(h: SkillHit, nowS: number): void {
      embers.burst(4, h.x, h.y + 0.6, h.z, nowS, 0, 0, 0.6, 0, 0.5);
    },
    frame(nowS, px, py, pz): void {
      if (nowS >= until) return;
      const fade = Math.min(1, (until - nowS) / 0.4, (nowS - since) / 0.3 + 0.001);
      vortex.pushBody(px, py, pz, since, fade, 1, 1.15, 0);
      vortex.pushBody(px, py, pz, since, fade, -1, 0.8, 0);
      ring.pushBody(px, py, pz, since, fade, 0, radius, 0);
      for (let k = 0; k < orbitN; k += 1) embers.pushBody(px, py, pz, 0, 0, 0, radius * 0.9, 3);
    },
  };
}

// ------------------------------------------------------------- Creeping Blight

const SPORE_FRAGMENT = /* glsl */ `${BODY_FRAME}
void main(){vec2 p=bodyP();float tail=uHead*uSize.x/uR0;float x=p.x;
 float along=clamp(-x/tail,0.,1.);float rc=length(p);
 float swirl=fbm(vec3(p*1.4+vec2(uTime*1.5,0.),vS.x));
 float orb=smoothstep(1.,.55,rc);
 float cloud=smoothstep(2.2,.5,length(vec2(p.x*.6,p.y))+.7*(swirl-.5))*(1.-.5*along);
 float tend=0.;for(int k=0;k<3;k++){float fk=float(k);
  float yy=sin(x*2.4-uTime*9.+fk*2.1)*(.25+.5*along)*(1.+fk*.3);
  tend=max(tend,smoothstep(.2,0.,abs(p.y-yy))*(x<0.?1.:0.)*(1.-along)*step(-tail,x));}
 float rimGlow=smoothstep(.25,0.,abs(rc-1.05))*.8;float sd=softDepth(vZ,.5);
 vec3 rgb=uRim*cloud*.5+ramp3(.85)*orb*1.2+ramp3(1.)*pow(max(1.-rc/.6,0.),2.)*1.1+ramp3(.55)*(tend*.6+rimGlow);
 gl_FragColor=vec4(rgb*sd,clamp(cloud*.85+orb+tend*.5,0.,1.)*sd);}`;

const CLOUD_FRAGMENT = /* glsl */ `
uniform float uRow;
void main(){float w=clamp(vA.z,0.,1.);
 float nz=fbm(vec3((vUv-.5)*3.+vS.x*7.,uTime*.4));
 float puff=smoothstep(1.,.15,length((vUv-.5)*2.)+.5*(nz-.5));
 float cov=mix(flipCover(vUv,uRow,vT),puff,step(.5,w));
 float a=clamp(cov*1.3,0.,1.)*(1.-smoothstep(.4,1.,vT))*mix(softDepth(vZ,1.),1.,w);
  float edge=smoothstep(.05,.4,cov)*(1.-smoothstep(.4,.85,cov))*(1.-smoothstep(.4,1.,vT));
 gl_FragColor=vec4(ramp3(.62)*a*.55+uRim*edge*.9,clamp(a*.6+edge*.45,0.,1.));}`;

const PUDDLE_FRAGMENT = /* glsl */ `
void main(){vec2 p=(vUv-.5)*2.;float r=length(p);float n=fbm(vec3(p*2.4,vS.x*5.));
 float e=1.-exp(-8.*vAge);float disc=smoothstep(e,e-.25,r+.35*n);float life=1.-smoothstep(.55,1.,vT);
 float rimBand=smoothstep(.12,0.,abs(r+.35*n-e*.9))*life;
 float bub=smoothstep(.07,.02,length(fract(p*3.+vS.xy*7.)-.5)-.18+.12*sin(uTime*5.+p.x*9.))*disc*.6;
 gl_FragColor=vec4(uRim*disc*.6*life+ramp3(.8)*(rimBand*1.3+bub*1.2*life),clamp(disc*.8*life+rimBand*.5,0.,1.));}`;

function creepingBlight(env: SkillEnv): SkillFx {
  return boltFx(env, {
    length: 2.1,
    width: 0.9,
    head: 0.74,
    r0: 0.2,
    fragment: SPORE_FRAGMENT,
    moteLook: [0.4, 1.6, 2, 0.9],
    pathTrailS: 0.06,
    motion: [1.2, -0.4, 1, 0.8],
    size: [0.2, 0.06, 4, 0.3],
    trailKeep: 6,
    burstCount: 8,
    burstMotion: [2.2, -1.5, 1.4, 0.7],
    burstSize: [0.2, 0.06, 0, 0.4],
    plume: CLOUD_FRAGMENT,
    plumeSize: [0.7, 1.2, 2.2, 0.3],
    plumeUniforms: { uRow: { value: SMOKE_ROW } },
    groundFragment: PUDDLE_FRAGMENT,
    groundRadius: 0.9,
    groundLife: 2,
  });
}

export const voltaicArcBuilder: SkillBuilder = { skillId: "voltaic_arc", build: voltaicArc };
export const flameNovaBuilder: SkillBuilder = { skillId: "flame_nova", build: flameNova };
export const infernoMaelstromBuilder: SkillBuilder = {
  skillId: "inferno_maelstrom",
  build: infernoMaelstrom,
};
export const creepingBlightBuilder: SkillBuilder = {
  skillId: "creeping_blight",
  build: creepingBlight,
};
