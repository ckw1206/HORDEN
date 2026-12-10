/**
 * `render/effects/skill-mage-ice` — the Mage's two Ice skills (`23` §6.1): Frost Shard, ported from
 * the prototype (`tools/vfx-proto`), and Glacial Bloom. L4, three.js.
 *
 * Frost Shard: a faceted crystal (instanced mesh, Fresnel and a sparkle highlight) in a vapour
 * flow shell with spiralling frost motes; on a hit it shatters into tumbling shards, throws mist
 * puffs of the baked smoke flipbook through the Ice ramp, and freezes a ground ring with seven
 * crystal spikes. Glacial Bloom: ice blades growing out of a frozen disc for the zone's length,
 * breathing mist and ice glints, with petals erupting at each hit.
 */

import { ABILITY_DEFS } from "@/content/abilities";
import {
  Float32BufferAttribute,
  BufferGeometry,
  OctahedronGeometry,
  Vector2,
  Vector4,
} from "three";
import { FLIP } from "./layer";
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

const SMOKE_ROW = FLIP.smoke / 8;

/** A flat-shaded octahedron stretched to `(sx, sy, sz)` and lifted by `lift`, non-indexed with its own normals. */
function prism(sx: number, sy: number, sz: number, lift: number): BufferGeometry {
  const g = new OctahedronGeometry(1, 0).scale(sx, sy, sz).translate(0, lift, 0).toNonIndexed();
  g.computeVertexNormals();
  if (g.getAttribute("uv") === undefined) {
    g.setAttribute(
      "uv",
      new Float32BufferAttribute(new Float32Array(g.getAttribute("position").count * 2), 2),
    );
  }
  return g;
}

/**
 * One ice cluster: a tall kinked four-sided spike (base radius 1, height 1) with two shorter shards
 * leaning off its foot, flat shaded. Heights and widths are scaled per instance in the vertex shader.
 */
function spikeCluster(): BufferGeometry {
  const pos: number[] = [];
  const tri = (a: number[], b: number[], c: number[]): void => {
    pos.push(...a, ...b, ...c);
  };
  const spike = (ox: number, oz: number, r: number, h: number, tx: number, tz: number): void => {
    const ring = (y: number, rad: number, kx: number, kz: number): number[][] =>
      [0, 1, 2, 3].map((i) => {
        const a = i * 1.5707963 + 0.5;
        return [ox + kx + Math.cos(a) * rad, y, oz + kz + Math.sin(a) * rad];
      });
    const b = ring(0, r, 0, 0);
    const m = ring(h * 0.48, r * 0.5, tx * 0.35, tz * 0.35);
    const apex = [ox + tx, h, oz + tz];
    for (let i = 0; i < 4; i += 1) {
      const j = (i + 1) % 4;
      tri(b[i]!, b[j]!, m[j]!);
      tri(b[i]!, m[j]!, m[i]!);
      tri(m[i]!, m[j]!, apex);
    }
  };
  spike(0, 0, 1, 1, 0.12, -0.08);
  spike(0.85, 0.2, 0.62, 0.55, 0.3, 0.1);
  spike(-0.7, -0.45, 0.5, 0.4, -0.25, 0.05);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute("uv", new Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}

/** The Ice facet shading both crystal layers share: a flat normal from the screen derivatives. */
const FACET = /* glsl */ `
varying vec3 vP;varying vec3 vL;
vec3 facetNormal(){vec3 c=cross(dFdx(vP),dFdy(vP));float l=length(c);return l>1e-12?c/l:vec3(0.,1.,0.);}
vec4 iceShade(float inner,float fade){
 vec3 N=facetNormal();vec3 toCam=cameraPosition-vP;float cl=length(toCam);vec3 V=cl>1e-4?toCam/cl:vec3(0.,0.,1.);
 vec3 L=vec3(.28,.88,.4);float f=pow(max(1.-abs(dot(N,V)),0.),2.2);
 float facet=.4+.6*max(0.,dot(N,L));float spec=pow(max(dot(reflect(-L,N),V),0.),24.);
 float v=clamp(.12+facet*.3+f*.35+inner*.12,0.,.72);
 vec3 rgb=ramp3(v)*(.8+.3*inner)+ramp3(1.)*spec*.45*uFlash;
 return vec4(rgb*fade,fade);}
`;

/** Frost Shard's crystal: body (mode 1, spinning along its heading) and shatter shards (mode 0, ballistic). */
const CRYSTAL_VERTEX = /* glsl */ `${SKILL_VERTEX_HEAD}varying vec3 vP;varying vec3 vL;
void main(){vUv=uv;vS=aSeed;vA=aA;vAge=uTime-aO.w;vT=0.;vL=position;vec3 lp=position;vec3 pos;
 if(aA.w>.5){
  if(aA.z<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
  vec3 f=vec3(aA.x,0.,aA.y);vec3 r=vec3(aA.y,0.,-aA.x);float sp=uTime*7.+aSeed.x*6.2831853;float c=cos(sp),s=sin(sp);
  pos=aO.xyz+(r*(lp.x*c-lp.y*s)+vec3(0.,1.,0.)*(lp.x*s+lp.y*c)+f*lp.z)*aA.z;
 }else{
  float life=.95*(.7+.5*aSeed.w);vT=vAge/life;if(vAge<0.||vT>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
  float ang=aSeed.x*6.2831853;float el=.25+.75*aSeed.y;float cr=sqrt(max(1.-el*el,0.));
  vec3 dir=vec3(cos(ang)*cr,el,sin(ang)*cr);float sp0=7.*(.4+.8*aSeed.z);
  vec3 base=aO.xyz+dir*sp0*(1.-exp(-1.6*vAge))/1.6;base.y-=8.*vAge*vAge;base.y=max(base.y,aO.y-.84);
  float a=vAge*(6.+8.*aSeed.z);float ca=cos(a),sa=sin(a);
  vec3 l2=vec3(lp.x*ca+lp.z*sa,lp.y,-lp.x*sa+lp.z*ca);float b=a*.7+aSeed.y*6.;float cb=cos(b),sb=sin(b);
  l2=vec3(l2.x,l2.y*cb-l2.z*sb,l2.y*sb+l2.z*cb);
  pos=base+l2*aA.z*(.45+.55*aSeed.y)*(1.-smoothstep(.7,1.,vT));
 }
 vP=pos;vec4 mv=viewMatrix*vec4(pos,1.);vZ=mv.z;gl_Position=projectionMatrix*mv;}`;

const CRYSTAL_FRAGMENT = /* glsl */ `${FACET}
void main(){float inner=smoothstep(0.,1.2,1.-abs(vL.z)/1.2);float fade=1.-smoothstep(.72,1.,vT);
 gl_FragColor=iceShade(inner,fade);}`;

/** The vapour cone behind the crystal: a flow shell, noise scrolled along the tail and eroded toward it. */
const VAPOUR_FRAGMENT = /* glsl */ `
uniform vec2 uSize;uniform float uHead;
void main(){float along=clamp((uHead-vUv.x)/uHead,0.,1.);float side=abs(vUv.y-.5)*2.;
 float n=fbm(vec3(vUv.x*5.-uTime*6.,vUv.y*4.,uTime*.8+vS.x));
 float w=mix(.35,.95,along);float body=clamp((1.-side/w)*(.5+n)-along*.5,0.,1.)*step(vUv.x,uHead+.04);
 float sd=softDepth(vZ,.8);float a=smoothstep(.04,.4,body)*sd;
 gl_FragColor=vec4(ramp3(min(body,.6))*a*1.1+uRim*a*.2,a*.6);}`;

/** The frost ring: SDF with seven crystal spikes, voronoi ice, expanding and freezing. */
const FROST_RING_FRAGMENT = /* glsl */ `
void main(){vec2 p=(vUv-.5)*2.*1.7;float r=length(p);float an=r>1e-4?atan(p.y,p.x):0.;
 float e=1.-exp(-6.*vAge);float spk=pow(max(abs(sin(an*3.5)),0.),3.);float edge=e*(.55+.45*spk);
 float fill=smoothstep(edge,edge-.16,r);float rim=smoothstep(.1,0.,abs(r-edge));
 vec2 vv=voronoiEdge(p*3.6+vS.x*9.);float crystal=1.-smoothstep(0.,.1,vv.y);
 float v=clamp(fill*(.3+.5*fbm(vec3(p*2.,1.)))+rim*.9+crystal*fill*.8,0.,1.);
 float life=1.-smoothstep(.55,1.,vT);float a=v*life;
 gl_FragColor=vec4(ramp3(v)*a+uRim*fill*.25*life,max(a*.6,fill*.35*life));}`;

/** The mist puffs: the baked smoke flipbook through the Ice ramp. */
const MIST_FRAGMENT = /* glsl */ `
uniform float uRow;
void main(){float cov=flipCover(vUv,uRow,vT);float a=cov*(1.-vT)*.7*softDepth(vZ,1.2);
 gl_FragColor=vec4(ramp3(.25+.4*cov)*a,a*.6);}`;

function frostShard(env: SkillEnv): SkillFx {
  const bodies = env.def.bodiesMax;
  const keep = env.lowTier ? 0.5 : 1;
  const shardN = Math.max(4, Math.round(8 * keep));
  const moteN = Math.max(2, Math.round(7 * keep));
  const crystal = env.layer({
    kind: "custom",
    vertex: CRYSTAL_VERTEX,
    geometry: prism(0.2, 0.2, 0.85, 0),
    capacity: bodies + 10 * shardN,
    bodyCap: bodies,
    fragment: CRYSTAL_FRAGMENT,
    options: { depthWrite: false },
    order: 7,
  });
  const vapour = env.layer({
    kind: "body",
    capacity: bodies,
    bodyCap: bodies,
    uniforms: { uSize: { value: new Vector2(2.4, 0.8) }, uHead: { value: 0.92 } },
    fragment: VAPOUR_FRAGMENT,
    order: 6,
  });
  const motes = env.layer({
    kind: "motes",
    capacity: bodies * moteN + 10 * 8,
    bodyCap: bodies * moteN,
    uniforms: moteUniforms([2.2, 2, 1.4, 0.75], [0.15, 0.03, 8, 0.4], [0.45, 2.1, 1, 1.1]),
    fragment: MOTE_FRAGMENT,
    order: 8,
  });
  const mist = env.layer({
    kind: "billboard",
    capacity: 30,
    uniforms: { uP: { value: new Vector4(0.9, 0.6, 1.4, 0.6) }, uRow: { value: SMOKE_ROW } },
    fragment: MIST_FRAGMENT,
    order: 5,
  });
  const ring = env.layer({
    kind: "ground",
    capacity: 10,
    uniforms: { uExt: { value: new Vector2(1.7, 1.6) } },
    fragment: FROST_RING_FRAGMENT,
    order: 1,
  });
  let seed = 0;
  return {
    layers: [crystal, vapour, motes, mist, ring],
    body(x, y, z, yaw, nowS): void {
      const sx = Math.sin(yaw);
      const sz = Math.cos(yaw);
      crystal.pushBody(x, y, z, nowS, sx, sz, 1, 1);
      vapour.pushBody(x, y, z, nowS, sx, sz, 1, 0);
      for (let k = 0; k < moteN; k += 1) motes.pushBody(x, y, z, 0, sx, sz, 1, 1);
    },
    cast(c: SkillCast, nowS: number): void {
      motes.burst(
        4,
        c.x + Math.sin(c.yaw) * 0.6,
        c.y + 1.2,
        c.z + Math.cos(c.yaw) * 0.6,
        nowS,
        0,
        0,
        0.4,
        0,
        0.9,
      );
    },
    impact(h: SkillHit, nowS: number): void {
      seed += 1;
      const roll = (seed * 2.399963) % 6.2831853;
      crystal.burst(shardN, h.x, h.y + 0.9, h.z, nowS, 0, 0, 0.9, 0, 1.1);
      motes.burst(8, h.x, h.y + 0.9, h.z, nowS, Math.sin(h.yaw), Math.cos(h.yaw), 1, 0, 1.4);
      for (let k = 0; k < 3; k += 1) {
        mist.burst(
          1,
          h.x + Math.cos(roll + k * 2.1) * 0.5,
          h.y + 0.2,
          h.z + Math.sin(roll + k * 2.1) * 0.5,
          nowS,
          1,
          roll + k,
          0,
          0,
          1.1,
        );
      }
      ring.burst(1, h.x, h.y, h.z, nowS, 0, 0, 1.3, roll, 1.6);
    },
  };
}

/** Glacial Bloom's blades: zone blades growing for the zone's length (mode 0) and hit petals (mode 1). */
const BLADE_VERTEX = /* glsl */ `${SKILL_VERTEX_HEAD}varying vec3 vP;varying vec3 vL;
void main(){vUv=uv;vS=aSeed;vA=aA;vAge=uTime-aO.w;vL=position;vec3 lp=position;
 float ang=aSeed.x*6.2831853;vec2 dir=vec2(cos(ang),sin(ang));vec3 base;float h;float g;float lean;
 if(aA.w<.5){float dur=aA.x;float life=dur+.45;vT=vAge/life;if(vAge<0.||vT>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
  float rr=aA.z*aSeed.y*.92;float rn=rr/aA.z;base=aO.xyz+vec3(dir.x*rr,0.,dir.y*rr);
  float tall=pow(max(aSeed.z,0.),3.);h=(.55+2.9*tall)*(1.-.55*rn)+.25;
  float grow=1.-pow(max(1.-clamp((vAge-rn*.4-aSeed.w*.12)/.34,0.,1.),0.),3.);g=grow*(1.-smoothstep(dur,dur+.4,vAge));
  lean=.35*(aSeed.w-.5)+.25*rn;}
 else{float life=.7;vT=vAge/life;if(vAge<0.||vT>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
  base=aO.xyz+vec3(dir.x,0.,dir.y)*.9*(.4+.6*aSeed.y);h=.7+.9*aSeed.z;
  g=(1.-pow(max(1.-clamp(vAge/.15,0.,1.),0.),3.))*(1.-smoothstep(.45,.7,vAge));lean=.25*(aSeed.w-.5);}
 float wid=.16+.2*aSeed.x;vec3 q=vec3(lp.x*wid*(.6+.8*aSeed.z),lp.y*h*g,lp.z*wid*(.6+.8*aSeed.z));q.xz+=dir*lean*q.y;
 vec3 pos=base+q;vP=pos;vec4 mv=viewMatrix*vec4(pos,1.);vZ=mv.z;gl_Position=projectionMatrix*mv;}`;

const BLADE_FRAGMENT = /* glsl */ `${FACET}
void main(){float fade=1.-smoothstep(.85,1.,vT);
 vec3 N=facetNormal();vec3 toCam=cameraPosition-vP;float cl=length(toCam);vec3 V=cl>1e-4?toCam/cl:vec3(0.,0.,1.);
 vec3 L=vec3(.28,.88,.4);float f=pow(max(1.-abs(dot(N,V)),0.),1.6);float lit=max(dot(N,L),0.);
 float spec=pow(max(dot(reflect(-L,N),V),0.),20.);
 float tw=pow(max(sin(uTime*8.+vS.x*40.+vP.y*6.),0.),6.);
 float tip=clamp(vL.y,0.,1.);
 vec3 rgb=uRim*.9+ramp3(.18+.22*lit)*(.55+.5*(1.-tip))+ramp3(.8)*f*(.9+.6*tip)+ramp3(1.)*(spec*.7+spec*tw*1.2);
 gl_FragColor=vec4(rgb*vec3(1.,1.,.78)*fade,fade*(.9-.15*tip));}`;

/** The frozen disc: a glyph that fades into frost, voronoi ice and a breathing glow, until the zone ends. */
const DISC_FRAGMENT = /* glsl */ `
uniform float uDur;
void main(){vec2 p=(vUv-.5)*2.*1.15;float r=length(p);float an=r>1e-4?atan(p.y,p.x):0.;
 float e=1.-exp(-7.*vAge);float spk=pow(max(abs(sin(an*5.)),0.),3.);float edge=e*(.82+.18*spk);
 float fill=smoothstep(edge,edge-.12,r);float rim=smoothstep(.07,0.,abs(r-edge));
 float breath=.85+.15*sin(uTime*3.+vS.y*6.);
 float n=fbm(vec3(p*2.5,vS.x));
 float v=clamp(fill*(.12+.25*n)*breath+rim*.9,0.,1.);
 float rune=(smoothstep(.04,0.,abs(r-.95))+smoothstep(.04,0.,abs(r-.78))+smoothstep(.05,0.,abs(fract(an*1.9099)-.5)-.4)*step(r,.95)*step(.78,r))*(1.-smoothstep(.15,.34,vAge));
 float end=1.-smoothstep(uDur,uDur+.5,vAge);
 float a=(v+rune)*end;
 gl_FragColor=vec4(ramp3(clamp(v+rune*.8,0.,1.))*a+uRim*fill*.2*end,max(a*.55,fill*.3*end));}`;

function glacialBloom(env: SkillEnv): SkillFx {
  const def = ABILITY_DEFS.find((d) => d.id === "glacial_bloom")!;
  const radius = def.radiusM;
  const dur = def.areaDurationS;
  const keep = env.lowTier ? 0.5 : 1;
  const bladeN = Math.max(8, Math.round(44 * keep));
  const blades = env.layer({
    kind: "custom",
    vertex: BLADE_VERTEX,
    geometry: spikeCluster(),
    capacity: 2 * bladeN + 10 * 6,
    fragment: BLADE_FRAGMENT,
    order: 7,
  });
  const disc = env.layer({
    kind: "ground",
    capacity: 2,
    uniforms: { uExt: { value: new Vector2(1.15, dur + 0.7) }, uDur: { value: dur } },
    fragment: DISC_FRAGMENT,
    order: 1,
  });
  const mist = env.layer({
    kind: "billboard",
    capacity: 20,
    uniforms: { uP: { value: new Vector4(dur + 0.4, 1.2, 1.9, 0.2) }, uRow: { value: SMOKE_ROW } },
    fragment: MIST_FRAGMENT,
    order: 5,
  });
  const glints = env.layer({
    kind: "motes",
    capacity: 90,
    uniforms: moteUniforms([0.5, -0.3, 0.6, 1.3], [0.16, 0.04, 0, 0.5], [0.55, 2.4, 1, 0.8]),
    fragment: MOTE_FRAGMENT,
    order: 8,
  });
  let seed = 0;
  const frac = (n: number): number => (n * 0.6180339887) % 1;
  return {
    layers: [blades, disc, mist, glints],
    cast(c: SkillCast, nowS: number): void {
      seed += 1;
      const cx = c.hasTarget ? c.tx : c.x;
      const cz = c.hasTarget ? c.tz : c.z;
      blades.burst(bladeN, cx, c.y, cz, nowS, dur, 0, radius, 0, dur + 0.45);
      disc.burst(1, cx, c.y, cz, nowS, 0, 0, radius, seed, dur + 0.7);
      for (let k = 0; k < 8; k += 1) {
        const a = frac(seed + k * 1.7) * 6.2831853;
        const r = radius * 0.8 * frac(seed * 3.1 + k * 0.37);
        mist.burst(
          1,
          cx + Math.cos(a) * r,
          c.y + 0.1,
          cz + Math.sin(a) * r,
          nowS + k * 0.05,
          1,
          a,
          0,
          0,
          dur + 0.4,
        );
      }
      for (let k = 0; k < 10; k += 1) {
        const a = frac(seed * 1.3 + k * 2.1) * 6.2831853;
        const r = radius * 0.95 * frac(seed * 0.7 + k * 0.53);
        glints.burst(
          3,
          cx + Math.cos(a) * r,
          c.y + 0.3,
          cz + Math.sin(a) * r,
          nowS + k * 0.12,
          0,
          0,
          1,
          0,
          1.6,
        );
      }
    },
    impact(h: SkillHit, nowS: number): void {
      blades.burst(6, h.x, h.y, h.z, nowS, 0, 0, 1, 1, 0.7);
      glints.burst(4, h.x, h.y + 0.6, h.z, nowS, 0, 0, 1.4, 0, 1);
    },
  };
}

/** Frost Shard (`23` §6.1): crystal, vapour cone, frost motes, shatter shards, mist, frost ring. */
export const frostShardBuilder: SkillBuilder = { skillId: "frost_shard", build: frostShard };

/** Glacial Bloom (`23` §6.1): growing ice blades, frozen disc, breathing mist, glints. */
export const glacialBloomBuilder: SkillBuilder = { skillId: "glacial_bloom", build: glacialBloom };
