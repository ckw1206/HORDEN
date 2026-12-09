/**
 * `render/effects/ult-maw-glsl` — the shaders of Verdant Maw's layers (`23` §5.4): the seed crack,
 * the creeping vines, the maw (the built jaw mesh, its bite animated in the vertex shader), the
 * thorns, the pollen ring and the mist puff. L4, headless (strings). The group sits where the
 * guardian appears. The jaw, thorns and spores read the Earth ramp or the Poison ramp (two
 * materials of the same shader chunks).
 *
 * `uT` is the age since the cast, `uAge` the age since the maw bursts out (negative before).
 */

const GROUND_VERTEX = `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`;

/** The seed: a soil disc cracking open with glowing seams, growing out from the centre. */
export const SEED = {
  vertex: GROUND_VERTEX,
  fragment: /* glsl */ `
varying vec2 vUv;uniform float uT;uniform float uAge;uniform float uActive;uniform float uLinger;uniform float uRadius;
void main(){vec2 p=(vUv-.5)*14.;float r=length(p);
 float edge=voronoiEdge(p*1.1+vec2(5.)).y;float crack=1.-smoothstep(0.,.14,edge);
 float grow=1.-smoothstep(uT*5.,uT*5.+1.,r);float lim=1.-smoothstep(uRadius*.9,uRadius*1.35,r);
 float live=1.-smoothstep(uActive,uLinger,max(uAge,0.));
 float soil=(1.-smoothstep(1.6,3.4,r+.8*fbm(vec3(p*.4,2.))))*smoothstep(0.,.3,uT)*live;
 float seam=crack*grow*lim*live*(.7+.3*sin(uT*9.));
 vec3 c=ramp3(.35+.55*seam)*seam*1.4;
 gl_FragColor=vec4(mix(vec3(.05,.035,.02),c,seam),clamp(soil*.8+seam,0.,1.));}`,
};

/** Vine tendrils creeping outward over the ground, thin dark-green lines with a bright body. */
export const VINES = {
  vertex: GROUND_VERTEX,
  fragment: /* glsl */ `
varying vec2 vUv;uniform float uT;uniform float uImpactAt;uniform float uAge;uniform float uActive;uniform float uLinger;uniform float uRadius;
void main(){vec2 p=(vUv-.5)*14.;float r=length(p);float a=length(p)>1e-4?atan(p.y,p.x):0.;
 float R=uRadius*1.5*min(uT/uImpactAt,1.);
 float line=smoothstep(.16,0.,abs(sin(a*3.5+r*1.3+.7*sin(r*2.4))))*(1.-smoothstep(R-.5,R,r))*smoothstep(.4,.9,r);
 float live=1.-smoothstep(uActive,uLinger,max(uAge,0.));
 float n=.6+.4*fbm(vec3(p*.9,uT));
 float al=line*live*n;
 gl_FragColor=vec4(mix(uRim*.8,ramp3(.5),smoothstep(.2,.8,n)),al);}`,
};

/**
 * The maw: two jaw halves (the built dome with its tooth ring, the upper one mirrored) bursting out
 * of the ground, hinged at the back, biting and sinking away. Outside: bark with dark vine ridges in
 * the poison ramp; inside: a dark hollow with a faint glow; the teeth read pale.
 */
export const JAW = {
  vertex: /* glsl */ `
uniform float uAge;uniform float uActive;uniform float uLinger;uniform float uUpper;uniform float uScale;
varying vec3 vN;varying float vAo;varying float vSeam;varying vec3 vL;varying vec3 vP;
void main(){vAo=color.r;vSeam=color.g;vL=position;
 float pop=clamp((uAge+.1)/.3,0.,1.);pop=1.-pow(max(1.-pop,0.),3.);
 float sink=smoothstep(uActive,uLinger,max(uAge,0.));
 float bite=.5+.5*sin(max(uAge,0.)*9.-1.2);
 float open=(1.05+.45*bite)*pop*(1.-sink)*step(-.1,uAge);
 vec3 q=position;vec3 n=normal;
 if(uUpper>.5){q.y=-q.y;n.y=-n.y;}
 vec3 h=vec3(0.,0.,-2.9);
 float phi=uUpper>.5?-open:open*.12;float cf=cos(phi),sf=sin(phi);
 vec3 r=q-h;r=vec3(r.x,r.y*cf-r.z*sf,r.y*sf+r.z*cf);q=h+r;
 n=vec3(n.x,n.y*cf-n.z*sf,n.y*sf+n.z*cf);
 float lift=mix(-2.6,1.3,pop)-sink*2.6;
 vec3 w=q*uScale*(.3+.7*pop*(1.-.4*sink));w.y+=lift*uScale;
 vec4 wp=modelMatrix*vec4(w,1.);vP=wp.xyz;
 vN=normalize(mat3(modelMatrix)*n);
 gl_Position=projectionMatrix*viewMatrix*wp;}`,
  fragment: /* glsl */ `
varying vec3 vN;varying float vAo;varying float vSeam;varying vec3 vL;varying vec3 vP;uniform float uUpper;
void main(){bool inside=(gl_FrontFacing==(uUpper>.5));
 vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;
 float l=.3+.7*max(dot(N,normalize(vec3(.3,.9,.4))),0.);
 float ang=length(vL.xy)>1e-4?atan(vL.y,vL.x):0.;
 float vein=1.-smoothstep(.0,.22,abs(sin(ang*5.+vL.z*2.5+fbm(vL*1.4)*4.)));
 float n=fbm(vL*2.2);
 vec3 outer=ramp3(.02+.2*l+.1*n)*(.4+.6*vAo)+vec3(.22,.6,.1)*vein*(.55+.45*n);
 float fres=pow(max(1.-abs(dot(N,normalize(cameraPosition-vP))),0.),2.);
 vec3 hollow=mix(uRim*.25,vec3(.12,.35,.06),fres*.7+.2*n);
 vec3 c=inside?hollow:outer;
 c=mix(c,ramp3(.97)*1.1,smoothstep(.55,.9,vSeam)*.9);
 gl_FragColor=vec4(c,1.);}`,
};

/** Thorns bursting out around the maw: instanced, tilted away from it, erupting a beat apart. */
export const THORNS = {
  vertex: /* glsl */ `
attribute vec4 aSeed;uniform float uAge;uniform float uActive;uniform float uLinger;uniform float uRadius;
varying vec3 vN;varying float vTip;
void main(){float a=aSeed.x*6.2831;vec3 o=vec3(cos(a),0.,sin(a));vec3 tg=vec3(-o.z,0.,o.x);
 float d=aSeed.w*.15;float k=clamp((uAge-d)/.18,0.,1.);k=1.-pow(max(1.-k,0.),3.);
 float sink=smoothstep(uActive,uLinger,max(uAge,0.));
 float s=k*(.6+.8*aSeed.z)*(1.-sink)*step(0.,uAge);float t=.5+.6*aSeed.y;
 vec3 up=vec3(0.,1.,0.);
 vec3 q=position*s;vec3 nq=q.x*tg+q.y*(cos(t)*up+sin(t)*o)+q.z*(cos(t)*o-sin(t)*up);
 vec3 nn=normal.x*tg+normal.y*(cos(t)*up+sin(t)*o)+normal.z*(cos(t)*o-sin(t)*up);
 vec3 c=o*uRadius*(.4+.55*aSeed.y);vTip=clamp(position.y/2.4,0.,1.);
 vN=normalize(mat3(modelMatrix)*nn);
 gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(c+nq,1.);}`,
  fragment: /* glsl */ `
varying vec3 vN;varying float vTip;
void main(){float l=.3+.7*max(dot(normalize(vN),normalize(vec3(.3,.9,.4))),0.);
 gl_FragColor=vec4(mix(uRim*.6,ramp3(.08+.25*l),smoothstep(.0,.5,vTip))+ramp3(1.)*smoothstep(.8,1.,vTip)*.35,1.);}`,
};

/** The pollen ring: a poison-green shock edge sweeping out over the ground from the maw. */
export const POLLEN = {
  vertex: GROUND_VERTEX,
  fragment: /* glsl */ `
varying vec2 vUv;uniform float uAge;uniform float uActive;uniform float uRadius;
void main(){vec2 p=(vUv-.5)*14.;float r=length(p);float R=uRadius*min(max(uAge,0.)/uActive,1.);
 float w=.35*(1.-clamp(uAge/uActive,0.,1.))+.12;float ring=smoothstep(w,0.,abs(r-R));
 float v=ring*(.5+.8*fbm(vec3(p*.5,uAge*2.)));float a=v*step(0.,uAge)*(1.-smoothstep(.5,1.,uAge/uActive));
 gl_FragColor=vec4(ramp3(clamp(v,0.,1.))*a*1.1,a);}`,
};

/** A soft mist puff where the maw bursts out: the baked smoke flipbook, tinted green, normally blended. */
export const MIST = {
  vertex: /* glsl */ `
varying vec2 vUv;varying float vZ;uniform float uAge;
void main(){vUv=uv;float t=max(uAge,0.);vec4 mv=viewMatrix*modelMatrix*vec4(0.,1.2+t*.8,0.,1.);
 mv.xy+=position.xy*(3.+3.*t)*step(0.,uAge);vZ=mv.z;gl_Position=projectionMatrix*mv;}`,
  fragment: /* glsl */ `
varying vec2 vUv;varying float vZ;uniform float uAge;uniform float uRow;uniform float uActive;
void main(){float cov=flipCover(vUv,uRow,uAge/uActive);
 float a=clamp(cov*1.4,0.,1.)*softDepth(vZ,2.)*(1.-smoothstep(.5,1.,uAge/uActive))*step(0.,uAge)*.45;
 gl_FragColor=vec4(vec3(.36,.29,.2)*(.65+.4*cov),a);}`,
};

/** Soil clods thrown out of the ground: the debris clumps, ballistic, dark brown, lit. */
export const SOIL = {
  vertex: /* glsl */ `
attribute vec4 aSeed;uniform float uAge;varying vec3 vN;
void main(){vec3 r=hash13(aSeed.x*91.7);float ang=r.x*6.2831;float sp=1.2+2.4*aSeed.y;float t=max(uAge,0.);
 vec3 p=vec3(cos(ang),0.,sin(ang))*(1.2+sp*t*(1.-.2*t));p.y=(3.+5.*r.y)*t-4.9*t*t;
 if(p.y<0.){p.y=-p.y*.3;}p.y=max(p.y,.04);
 float sc=(.22+aSeed.w*.35)*(1.-smoothstep(.7,1.1,t))*step(0.,uAge);
 float sa=t*(3.+7.*aSeed.z);mat2 m=mat2(cos(sa),sin(sa),-sin(sa),cos(sa));
 vec3 q=position*sc;q.xy=m*q.xy;vN=normalize(normal);
 gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(p+q,1.);}`,
  fragment: /* glsl */ `
varying vec3 vN;
void main(){float l=.3+.7*max(dot(normalize(vN),normalize(vec3(.3,.9,.4))),0.);
 gl_FragColor=vec4(vec3(.22,.15,.09)*l+uRim*.15,1.);}`,
};
