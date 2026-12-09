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
varying vec2 vUv;uniform float uT;uniform float uAge;uniform float uActive;uniform float uLinger;
void main(){vec2 p=(vUv-.5)*14.;float r=length(p);
 float edge=voronoiEdge(p*1.1+vec2(5.)).y;float crack=1.-smoothstep(0.,.14,edge);
 float grow=1.-smoothstep(uT*5.,uT*5.+1.,r);float lim=1.-smoothstep(2.4,3.6,r);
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
varying vec2 vUv;uniform float uT;uniform float uImpactAt;uniform float uAge;uniform float uActive;uniform float uLinger;
void main(){vec2 p=(vUv-.5)*14.;float r=length(p);float a=length(p)>1e-4?atan(p.y,p.x):0.;
 float R=min(uT,uImpactAt)*6.5;
 float line=smoothstep(.16,0.,abs(sin(a*3.5+r*1.3+.7*sin(r*2.4))))*(1.-smoothstep(R-.5,R,r))*smoothstep(.4,.9,r);
 float live=1.-smoothstep(uActive,uLinger,max(uAge,0.));
 float n=.6+.4*fbm(vec3(p*.9,uT));
 float al=line*live*n;
 gl_FragColor=vec4(mix(uRim*.8,ramp3(.5),smoothstep(.2,.8,n)),al);}`,
};

/** The maw: the jaw mesh popping out of the ground, biting and sinking away, lit with ambient occlusion. */
export const JAW = {
  vertex: /* glsl */ `
uniform float uAge;uniform float uActive;uniform float uLinger;
varying vec3 vN;varying float vAo;varying float vSeam;varying float vH;
void main(){vAo=color.r;vSeam=color.g;
 float pop=clamp((uAge+.12)/.3,0.,1.);pop=1.-pow(max(1.-pop,0.),3.);
 float sink=smoothstep(uActive,uLinger,max(uAge,0.));
 float open=(.5+.5*sin(max(uAge,0.)*11.))*.55*(1.-sink)*step(0.,uAge);
 float side=position.z<0.?-1.:1.;
 float ca=cos(side*open),sa=sin(side*open);
 vec3 q=position;q.yz=vec2(q.y*ca-q.z*sa,q.y*sa+q.z*ca);
 q*=.55*pop*(1.-.6*sink);
 vH=clamp(position.y/2.3,0.,1.);
 vN=normalize(mat3(modelMatrix)*normal);
 gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(q,1.);}`,
  fragment: /* glsl */ `
varying vec3 vN;varying float vAo;varying float vSeam;varying float vH;
void main(){float l=.3+.7*max(dot(normalize(vN),normalize(vec3(.3,.9,.4))),0.);
 vec3 c=ramp3(.04+.3*l)*(.3+.7*vAo)+ramp3(.8)*vSeam*.25;
 gl_FragColor=vec4(c,1.);}`,
};

/** Thorns bursting out around the maw: instanced, tilted away from it, erupting a beat apart. */
export const THORNS = {
  vertex: /* glsl */ `
attribute vec4 aSeed;uniform float uAge;uniform float uActive;uniform float uLinger;
varying vec3 vN;varying float vTip;
void main(){float a=aSeed.x*6.2831;vec3 o=vec3(cos(a),0.,sin(a));vec3 tg=vec3(-o.z,0.,o.x);
 float d=aSeed.w*.15;float k=clamp((uAge-d)/.18,0.,1.);k=1.-pow(max(1.-k,0.),3.);
 float sink=smoothstep(uActive,uLinger,max(uAge,0.));
 float s=k*(.6+.8*aSeed.z)*(1.-sink)*step(0.,uAge);float t=.5+.6*aSeed.y;
 vec3 up=vec3(0.,1.,0.);
 vec3 q=position*s;vec3 nq=q.x*tg+q.y*(cos(t)*up+sin(t)*o)+q.z*(cos(t)*o-sin(t)*up);
 vec3 nn=normal.x*tg+normal.y*(cos(t)*up+sin(t)*o)+normal.z*(cos(t)*o-sin(t)*up);
 vec3 c=o*(1.1+1.4*aSeed.y);vTip=clamp(position.y/2.4,0.,1.);
 vN=normalize(mat3(modelMatrix)*nn);
 gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(c+nq,1.);}`,
  fragment: /* glsl */ `
varying vec3 vN;varying float vTip;
void main(){float l=.3+.7*max(dot(normalize(vN),normalize(vec3(.3,.9,.4))),0.);
 gl_FragColor=vec4(ramp3(.15+.4*l+.35*vTip)*(.5+.5*l),1.);}`,
};

/** The pollen ring: a poison-green shock edge sweeping out over the ground from the maw. */
export const POLLEN = {
  vertex: GROUND_VERTEX,
  fragment: /* glsl */ `
varying vec2 vUv;uniform float uAge;uniform float uActive;
void main(){vec2 p=(vUv-.5)*14.;float r=length(p);float R=min(uAge,uActive)*9.;
 float w=.9*(1.-clamp(uAge/uActive,0.,1.))+.2;float ring=smoothstep(w,0.,abs(r-R));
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
 float a=clamp(cov*1.4,0.,1.)*softDepth(vZ,2.)*(1.-smoothstep(.5,1.,uAge/uActive))*step(0.,uAge)*.7;
 gl_FragColor=vec4(vec3(.3,.46,.2)*(.7+.5*cov),a);}`,
};
