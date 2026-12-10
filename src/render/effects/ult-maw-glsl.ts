/**
 * `render/effects/ult-maw-glsl` — the shaders of Verdant Maw's layers (`23` §5.4): the seed crack
 * with the creeping vines, the maw (the built jaw mesh, its bite animated in the vertex shader), the
 * thorns, the pollen ring and the mist puff. L4, headless (strings). The group sits where the
 * guardian appears. The jaw, thorns and spores read the Earth ramp or the Poison ramp (two
 * materials of the same shader chunks).
 *
 * `uT` is the age since the cast, `uAge` the age since the maw bursts out (negative before).
 */

const GROUND_VERTEX = `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`;

/**
 * The ground layer, one quad: the seed (a soil disc cracking open with glowing seams, growing out from
 * the centre) under the vines (thin dark-green tendrils creeping outward with a bright body), composited
 * in the shader so the two cost one draw call.
 */
export const GROUND = {
  vertex: GROUND_VERTEX,
  fragment: /* glsl */ `
varying vec2 vUv;uniform float uT;uniform float uImpactAt;uniform float uAge;uniform float uActive;uniform float uLinger;uniform float uRadius;
void main(){vec2 p=(vUv-.5)*14.;float r=length(p);
 float live=1.-smoothstep(uActive,uLinger,max(uAge,0.));
 float edge=voronoiEdge(p*1.1+vec2(5.)).y;float crack=1.-smoothstep(0.,.14,edge);
 float grow=1.-smoothstep(uT*5.,uT*5.+1.,r);float lim=1.-smoothstep(uRadius*.9,uRadius*1.35,r);
 float soil=(1.-smoothstep(1.6,3.4,r+.8*fbm(vec3(p*.4,2.))))*smoothstep(0.,.3,uT)*live;
 float seam=crack*grow*lim*live*(.7+.3*sin(uT*9.));
 vec3 sc=mix(vec3(.05,.035,.02),ramp3(.35+.55*seam)*seam*1.4,seam);float sa=clamp(soil*.8+seam,0.,1.);
 float a=length(p)>1e-4?atan(p.y,p.x):0.;
 float R=uRadius*1.5*min(uT/uImpactAt,1.);
 float line=smoothstep(.16,0.,abs(sin(a*3.5+r*1.3+.7*sin(r*2.4))))*(1.-smoothstep(R-.5,R,r))*smoothstep(.4,.9,r);
 float n=.6+.4*fbm(vec3(p*.9,uT));
 float va=line*live*n;vec3 vc=mix(uRim*.8,ramp3(.5),smoothstep(.2,.8,n));
 float oa=va+sa*(1.-va);
 gl_FragColor=vec4((vc*va+sc*sa*(1.-va))/max(oa,1e-4),oa);}`,
};

/**
 * The maw: two jaw halves (one merged mesh, `aHalf` 0 lower / 1 upper, each a thick shell with its own
 * teeth) bursting out of the ground, hinged at the back, tilted up toward the camera, opening wide and
 * biting shut. Outside: bark in the earth ramp with green veins; inside (vertex colour B): a dark hollow
 * with a poison glow at the lip; the teeth (G) read pale.
 */
export const JAW = {
  vertex: /* glsl */ `
attribute float aHalf;
uniform float uAge;uniform float uActive;uniform float uLinger;uniform float uScale;uniform float uTilt;uniform float uRise;
varying vec3 vN;varying vec3 vC;varying vec3 vP;varying vec3 vL;
float gape(float a){float o=1.-pow(1.-clamp(a/.28,0.,1.),3.);
 float b1=smoothstep(.62,.8,a)*(1.-smoothstep(.98,1.16,a));float b2=smoothstep(1.42,1.58,a);
 return o*(1.-max(b1,b2))*(1.+.05*sin(a*8.));}
vec3 rotX(vec3 v,float c,float s){return vec3(v.x,v.y*c-v.z*s,v.y*s+v.z*c);}
void main(){vC=color.rgb;vL=position;
 float a=max(uAge,0.);
 float pop=clamp((uAge+.1)/.3,0.,1.);pop=1.-pow(max(1.-pop,0.),3.);
 float sink=smoothstep(uActive+.3,uLinger,a);
 float g=gape(a)*step(-.1,uAge);
 vec3 hinge=vec3(0.,1.15,-1.45);vec3 pivot=vec3(0.,.2,-1.2);
 float phi=aHalf>.5?-g*.95:g*.3;
 vec3 q=hinge+rotX(position-hinge,cos(phi),sin(phi));vec3 n=rotX(normal,cos(phi),sin(phi));
 float tl=-uTilt;
 q=pivot+rotX(q-pivot,cos(tl),sin(tl));n=rotX(n,cos(tl),sin(tl));
 float sc=uScale*(.3+.7*pop*(1.-.35*sink));
 vec3 w=q*sc;w.y+=(uRise+mix(-2.8,0.,pop)-sink*2.6)*uScale;
 vec4 wp=modelMatrix*vec4(w,1.);vP=wp.xyz;
 vN=normalize(mat3(modelMatrix)*n);
 gl_Position=projectionMatrix*viewMatrix*wp;}`,
  fragment: /* glsl */ `
varying vec3 vN;varying vec3 vC;varying vec3 vP;varying vec3 vL;
void main(){float inner=step(.5,vC.z);
 vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;
 vec3 V=normalize(cameraPosition-vP);
 float l=.3+.7*max(dot(N,normalize(vec3(.3,.9,.4))),0.);
 float fres=pow(1.-max(dot(N,V),0.),2.5);
 float n=fbm(vL*2.4);
 float ang=length(vL.xy)>1e-4?atan(vL.y-1.15,vL.x):0.;
 float vein=1.-smoothstep(0.,.2,abs(sin(ang*7.+vL.z*1.6+fbm(vL*1.6)*3.)));
 vec3 bark=mix(uRim*.45,ramp3(.3),clamp(l*.85+.1*n,0.,1.)*.75)*(.3+.7*vC.x)+vec3(.1,.38,.06)*vein*.45*(.4+n);
 bark+=vec3(.35,.85,.15)*fres*.35;
 float wet=smoothstep(.45,1.,vC.x);
 vec3 hollow=mix(vec3(.012,.03,.02),vec3(.07,.24,.05)+uRim*.1,wet*(.5+.5*n)+fres*.25);
 hollow+=vec3(.28,.7,.1)*pow(wet,6.)*.35;
 vec3 c=mix(bark,hollow,inner);
 float tooth=smoothstep(.5,.9,vC.y);
 vec3 bone=vec3(1.,.95,.78)*(.55+.45*l)*(.5+.5*vC.x);
 c=mix(c,bone,tooth);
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
 float a=clamp(cov*1.4,0.,1.)*softDepth(vZ,2.)*(1.-smoothstep(.5,1.,uAge/uActive))*step(0.,uAge)*.22;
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
