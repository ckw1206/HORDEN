/**
 * `render/effects/skill-star-fall` — the Star Fall event's falling star (隕星墜落, `R-19.7`,
 * `16` §12.5). L4, three.js.
 *
 * A cue on the skill stage, not a skill: the run renderer casts it when a star's telegraph
 * appears and hits it when the star lands (`render/world/star-fall-watch`). Four layers:
 *
 * - the star: a gold octahedron with a white core and an ink edge, spinning as it drops from the
 *   far side of the camera onto the telegraph's centre over the telegraph's wind-up, faster at the
 *   end (it lands as the ground circle bursts);
 * - its trail and glint: a gold streak behind it, and a four-point glint that brightens as it falls;
 * - the ground: while it falls, a gold ring that closes on the centre over a growing glow; at the
 *   impact, a flash, a ring front, an eight-point burst and an ink-cracked scorch that fades;
 * - star shards: gold diamonds thrown from the impact.
 *
 * The fall lasts the event's own `telegraphS`, read from its record; nothing here changes when or
 * where the star hits.
 */

import { starFall } from "@/content/events";
import { OctahedronGeometry, Vector2, Vector3 } from "three";
import {
  MOTE_FRAGMENT,
  SKILL_VERTEX_HEAD,
  heading,
  moteUniforms,
  type SkillBuilder,
  type SkillCast,
  type SkillEnv,
  type SkillFx,
  type SkillHit,
} from "./skill-kit";

/** The star's fall, seconds: the telegraph's wind-up. */
const FALL_S = Number(starFall.effect.params.telegraphS);
/** Where the star starts: this far out (away from the camera) and up from where it lands, metres. */
const FROM_OUT_M = 8;
const FROM_UP_M = 16;
/** The star's half height at the end of its fall, metres, and how much taller than wide it is. */
const STAR_SIZE_M = 0.6;
const STAR_STRETCH = 1.4;
/** How far either side of the camera's heading the star comes from, radians. */
const SIDE_RAD = 0.6;
/** The scorch's life after the impact, seconds. */
const SCORCH_S = 1.8;

/** The star's fall shared by its vertex shaders: centre `c` and fall direction from the instance. */
const FALL_GLSL = /* glsl */ `
uniform vec3 uFrom;
vec3 starAt(float k){vec3 to=aO.xyz+vec3(0.,.35,0.);return mix(to+vec3(aA.x*uFrom.x,uFrom.y,aA.y*uFrom.x),to,k);}
`;

/** The star: spun about its long axis, sheared to lean along its path, growing as it nears. */
const STAR_VERTEX = /* glsl */ `${SKILL_VERTEX_HEAD}${FALL_GLSL}
uniform vec2 uStar;varying vec3 vN;varying vec3 vV;
void main(){vUv=uv;vS=aSeed;vA=aA;vAge=uTime-aO.w;vT=vAge/max(aA.z,.01);
 if(vAge<0.||vT>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
 float k=vT*vT;vec3 c=starAt(k);
 float a=uTime*4.+aSeed.x*6.2831853;float ca=cos(a),sa=sin(a);
 vec3 p=position*vec3(1.,uStar.y,1.);vec3 n=normal*vec3(1.,1./uStar.y,1.);
 p=vec3(ca*p.x+sa*p.z,p.y,-sa*p.x+ca*p.z);n=vec3(ca*n.x+sa*n.z,n.y,-sa*n.x+ca*n.z);
 vec2 lean=aA.xy*(uFrom.x/uFrom.y);p.xz+=lean*p.y;n.y-=dot(lean,n.xz);
 vec3 w=c+p*uStar.x*(.6+.4*vT);
 vN=n;vV=cameraPosition-w;
 vec4 mv=viewMatrix*vec4(w,1.);vZ=mv.z;gl_Position=projectionMatrix*mv;}`;

/** Toon bands through the gold ramp, a white core where the star faces the camera, an ink edge. */
const STAR_FRAGMENT = /* glsl */ `varying vec3 vN;varying vec3 vV;
void main(){vec3 n=vN*inversesqrt(max(dot(vN,vN),1e-6));vec3 v=vV*inversesqrt(max(dot(vV,vV),1e-6));
 float f=clamp(dot(n,v),0.,1.);float lit=clamp(dot(n,vec3(.36,.86,.36)),0.,1.);
 float band=lit>.6?1.:(lit>.25?.62:.3);
 vec3 c=ramp3(.3+.45*band+.25*vT)+uHot*pow(max(f,0.),6.)*(.45+.45*vT)*uFlash;
 c=mix(c,uRim*.5,1.-smoothstep(.1,.28,f));
 gl_FragColor=vec4(c,1.);}`;

/**
 * Mode 0: a streak from the star back up its path, as long as the fall so far (at most `uTrail.x`
 * metres) and `uTrail.y` wide at the head. Mode 1: a camera-facing glint on the star.
 */
const TRAIL_VERTEX = /* glsl */ `${SKILL_VERTEX_HEAD}${FALL_GLSL}
uniform vec2 uTrail;
void main(){vUv=uv;vS=aSeed;vA=aA;vAge=uTime-aO.w;vT=vAge/max(aA.z,.01);
 if(vAge<0.||vT>=1.){gl_Position=vec4(2.,2.,2.,1.);return;}
 float k=vT*vT;vec3 head=starAt(k);
 if(aA.w>.5){vec4 mv=viewMatrix*vec4(head,1.);float sz=uTrail.y*(1.6+1.4*vT);
  float r=uTime*.8;float c=cos(r),s=sin(r);mv.xy+=vec2(c*position.x-s*position.y,s*position.x+c*position.y)*sz;
  vZ=mv.z;gl_Position=projectionMatrix*mv;return;}
 vec3 tail=starAt(max(k-min(uTrail.x/length(uFrom.xy+vec2(0.,1e-3)),k),0.));
 vec4 H=viewMatrix*vec4(head,1.);vec4 T=viewMatrix*vec4(tail,1.);
 vec2 ax=H.xy-T.xy;ax=dot(ax,ax)>1e-6?ax*inversesqrt(dot(ax,ax)):vec2(0.,1.);vec2 side=vec2(-ax.y,ax.x);
 vec4 mv=mix(T,H,uv.x);mv.xy+=side*(uv.y-.5)*uTrail.y*(.25+.75*uv.x);
 vZ=mv.z;gl_Position=projectionMatrix*mv;}`;

const TRAIL_FRAGMENT = /* glsl */ `
void main(){vec2 q=(vUv-.5)*2.;float a;vec3 c;
 if(vA.w>.5){float ray=max(1.-abs(q.x)*7.,0.)*max(1.-abs(q.y),0.)+max(1.-abs(q.y)*7.,0.)*max(1.-abs(q.x),0.);
  float core=pow(max(1.-length(q)*1.8,0.),2.);a=(ray*.8+core)*(.35+.65*vT);c=ramp3(.7+.3*core)*a*1.6*uFlash;}
 else{float across=1.-abs(q.y);float along=pow(max(vUv.x,0.),1.6);
  float flick=.75+.25*fbm(vec3(vUv.x*6.-uTime*9.,q.y*2.,vS.x*7.));
  a=pow(max(across,0.),2.)*along*flick*(.4+.6*vT);c=ramp3(.45+.5*vUv.x*across)*a*1.4;}
 gl_FragColor=vec4(c,clamp(a*.25,0.,1.));}`;

/**
 * Mode 0 (`a0` is the fall, seconds): the warning, a gold ring closing on the centre over a glow
 * and a faint four-point star that grow as the star nears. Mode 1: the impact.
 */
const GROUND_FRAGMENT = /* glsl */ `
void main(){vec2 p=(vUv-.5)*2.*1.4;float r=length(p);float ang=atan(p.y,p.x+1e-5)+vA.w;
 if(vA.y<.5){float t=vAge/max(vA.x,.01);if(t>=1.)discard;
  float ring=smoothstep(.07,0.,abs(r-mix(1.25,.12,t)))*(.35+.65*t);
  float glow=smoothstep(1.,0.,r/(.2+.8*t))*t*t;
  float star=pow(max(cos(2.*ang),0.),10.)*smoothstep(1.,.1,r)*t;
  vec3 c=ramp3(.55+.45*t)*(ring*1.1+glow*.7+star*.6);
  gl_FragColor=vec4(c,clamp(glow*.12,0.,1.));return;}
 float s=vAge;float n=fbm(vec3(p*3.,vS.x*5.));
 float flash=smoothstep(1.,0.,r+.2*n)*(1.-smoothstep(0.,.14,s));
 float ring=smoothstep(.12,0.,abs(r-(.2+1.05*(1.-exp(-7.*s)))))*(1.-smoothstep(.1,.5,s));
 float burst=(pow(max(cos(2.*ang),0.),14.)+.6*pow(max(cos(2.*ang+.785398),0.),14.))*smoothstep(1.3,.15,r)*(1.-smoothstep(0.,.4,s));
 vec2 vv=voronoiEdge(p*2.6+vS.x*9.);float crack=1.-smoothstep(0.,.1,vv.y);
 float mask=smoothstep(.95,.1,r+.35*n);float life=1.-smoothstep(.45,1.,s/${SCORCH_S.toFixed(2)});
 float hot=crack*mask*(1.-smoothstep(0.,.6,s));
 float disc=smoothstep(.85,.15,r+.25*n)*life;
 vec3 c=ramp3(1.)*flash*1.8*uFlash+ramp3(.75)*ring+ramp3(.85)*burst*1.3+ramp3(.55+.45*crack)*hot*1.3;
 gl_FragColor=vec4(c+uRim*disc*.35,disc*.55);}`;

function starFallFx(env: SkillEnv): SkillFx {
  const low = env.lowTier;
  const from = { uFrom: { value: new Vector3(FROM_OUT_M, FROM_UP_M, 0) } };
  const star = env.layer({
    kind: "custom",
    vertex: STAR_VERTEX,
    geometry: new OctahedronGeometry(1, 0),
    capacity: 4,
    uniforms: { ...from, uStar: { value: new Vector2(STAR_SIZE_M, STAR_STRETCH) } },
    fragment: STAR_FRAGMENT,
    options: { premultiplied: false, additive: false, transparent: false, depthWrite: true },
    order: 7,
  });
  const trail = env.layer({
    kind: "custom",
    vertex: TRAIL_VERTEX,
    capacity: 8,
    uniforms: { ...from, uTrail: { value: new Vector2(5, 0.7) } },
    fragment: TRAIL_FRAGMENT,
    order: 8,
  });
  const ground = env.layer({
    kind: "ground",
    capacity: 8,
    uniforms: { uExt: { value: new Vector2(1.4, SCORCH_S) } },
    fragment: GROUND_FRAGMENT,
    order: 1,
  });
  const shards = env.layer({
    kind: "motes",
    capacity: low ? 40 : 96,
    uniforms: moteUniforms([7.5, 14, 1.2, 0.75], [0.17, 0.03, 0, 0.4], [0.5, 2.4, 1, 1]),
    fragment: MOTE_FRAGMENT,
    order: 8,
  });
  const dir = { x: 0, z: 0 };
  let n = 0;
  let radius = 0;
  return {
    layers: [star, trail, ground, shards],
    cast(c: SkillCast, nowS: number): void {
      n += 1;
      radius = c.radiusM;
      // From beyond the landing point as the camera looks, either side in turn, so it falls in view.
      heading(c.yaw + (n % 2 === 0 ? SIDE_RAD : -SIDE_RAD), dir);
      star.burst(1, c.x, c.y, c.z, nowS, dir.x, dir.z, FALL_S, 0, FALL_S);
      trail.burst(1, c.x, c.y, c.z, nowS, dir.x, dir.z, FALL_S, 0, FALL_S);
      trail.burst(1, c.x, c.y, c.z, nowS, dir.x, dir.z, FALL_S, 1, FALL_S);
      ground.burst(1, c.x, c.y, c.z, nowS, FALL_S, 0, radius, n * 0.7, FALL_S);
    },
    impact(h: SkillHit, nowS: number): void {
      ground.burst(1, h.x, h.y, h.z, nowS, 0, 1, radius, n * 1.3, SCORCH_S);
      shards.burst(low ? 12 : 28, h.x, h.y + 0.4, h.z, nowS, 0, 0, 1, 0, 1);
      env.shock(h.x, h.y + 0.3, h.z, nowS, radius * 1.6, 14, 0.45);
    },
  };
}

export const starFallBuilder: SkillBuilder = { skillId: "star_fall", build: starFallFx };
