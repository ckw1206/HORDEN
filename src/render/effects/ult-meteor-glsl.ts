/**
 * `render/effects/ult-meteor-glsl` — the shaders of Pyre Cataclysm's layers (`23` §5.1). L4,
 * headless (strings). Every layer reads the shared ramp, noise and soft-depth chunks
 * (`ult-glsl`) and draws in the stage's local frame: the stage group sits on the impact point.
 *
 * `uT` is the stage's age since the cast, `uAge` the age since the impact (negative before it).
 */

const LIGHT_DIR = "normalize(vec3(.3,.9,.4))";

/** Core: the cratered rock, ridged lava seams that widen with `uHeat`, a Fresnel ember rim. */
export const ROCK = {
  vertex: /* glsl */ `
varying vec3 vN;varying vec3 vW;varying vec3 vObj;varying vec3 vC;
void main(){vObj=position;vN=normalize(mat3(modelMatrix)*normal);vC=color.rgb;
 vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragment: /* glsl */ `
varying vec3 vN;varying vec3 vW;varying vec3 vObj;varying vec3 vC;uniform float uHeat;
void main(){vec3 N=normalize(vN);vec3 V=normalize(cameraPosition-vW);
 float seam=1.-abs(fbm(vObj*2.3)*2.-1.);seam=smoothstep(.965-.07*uHeat,.995,seam);
 float l=.25+.75*max(dot(N,${LIGHT_DIR}),0.);
 vec3 basalt=vec3(.10,.08,.08)*(.6+l)*(.55+.45*vC.r);
 float rim=pow(max(1.-max(dot(N,V),0.),0.),2.);
 vec3 c=basalt+ramp3(clamp(seam*(.35+.65*uHeat)+rim*.5*uHeat,0.,1.))*(seam+rim*.35*uHeat);
 gl_FragColor=vec4(c,1.);}`,
};

/** Flow shell: the wake, a tapered cone with fbm scrolled along the fall, eroded toward the tail. */
export const WAKE = {
  vertex: /* glsl */ `
varying vec2 vUv;varying vec3 vP;varying float vZ;varying vec3 vN;
void main(){vUv=uv;vec3 p=position;p.z*=36.;p.xy*=1.7;vec4 w=modelMatrix*vec4(p,1.);vP=w.xyz;
 vN=normalize(mat3(modelMatrix)*normal);vec4 mv=viewMatrix*w;vZ=mv.z;gl_Position=projectionMatrix*mv;}`,
  fragment: /* glsl */ `
varying vec2 vUv;varying vec3 vP;varying float vZ;varying vec3 vN;uniform float uT;uniform float uFade;
void main(){float along=vUv.y;float n=fbm(vec3(vUv.x*14.,along*5.+uT*7.,uT*1.3));
 float body=(1.-along)*(.45+.9*n)-along*.65;float v=clamp(body*1.25,0.,1.);
 float fres=pow(max(dot(normalize(vN),normalize(cameraPosition-vP)),0.),.9);
 float a=smoothstep(0.,.35,v)*fres*softDepth(vZ,1.4)*uFade*2.2;gl_FragColor=vec4(ramp3(v)*a,min(a,1.));}`,
};

/** Impact plume: the baked explosion flipbook's greyscale through the ramp, soft-depth faded. */
export const FIREBALL = {
  vertex: /* glsl */ `
varying vec2 vUv;varying float vZ;uniform float uAge;
void main(){vUv=uv;vec4 mv=viewMatrix*modelMatrix*vec4(0.,2.4,0.,1.);
 float s=mix(2.2,6.5,1.-pow(max(1.-clamp(uAge/1.,0.,1.),0.),3.))*step(0.,uAge);
 mv.xy+=position.xy*s;vZ=mv.z;gl_Position=projectionMatrix*mv;}`,
  fragment: /* glsl */ `
varying vec2 vUv;varying float vZ;uniform float uAge;uniform float uRow;
void main(){float cov=flipCover(vUv,uRow,uAge/1.3);
 float v=cov*(1.-smoothstep(.3,.95,uAge));
 float a=clamp(cov*1.6,0.,1.)*softDepth(vZ,2.)*(1.-smoothstep(.55,1.,uAge))*step(0.,uAge);
 gl_FragColor=vec4(ramp3(v*.62)*a*.9,a);}`,
};

/** Shared by the shells that scale a unit cylinder or sphere (`uR` radius, `uH` height). */
const SHELL_VERTEX = /* glsl */ `
varying vec3 vP;varying vec3 vN;varying float vZ;varying vec3 vL;varying float vH;uniform float uR;uniform float uH;
void main(){vL=position;vec3 p=position;p.xz*=uR;p.y*=uH;vec4 w=modelMatrix*vec4(p,1.);vP=w.xyz;vH=w.y-modelMatrix[3].y;
 vN=normalize(mat3(modelMatrix)*normal);vec4 mv=viewMatrix*w;vZ=mv.z;gl_Position=projectionMatrix*mv;}`;

/** Flow shell: the pillar, an open cylinder with fbm scrolling upward, eroded by age. */
export const PILLAR = {
  vertex: SHELL_VERTEX,
  fragment: /* glsl */ `
varying vec3 vP;varying vec3 vN;varying float vZ;varying vec3 vL;varying float vH;uniform float uAge;
void main(){float h=clamp(vH/11.,0.,1.);
 float n=fbm(vec3(vL.x*3.,vP.y*.45-uAge*6.,vL.z*3.));float life=1.-smoothstep(.3,1.,uAge);
 float v=clamp((n*1.5-h*.75)*life+.05,0.,1.);
 float fres=pow(max(dot(normalize(vN),normalize(cameraPosition-vP)),0.),.7);
 float a=smoothstep(.12,.5,v)*fres*softDepth(vZ,1.8)*smoothstep(0.,.25,uAge)*(1.-h*.5)*.55;
 gl_FragColor=vec4(ramp3(v)*a,a);}`,
};

/** Impact core: an HDR flash sphere, 0.3 s of Fresnel glow. */
export const FLASH = {
  vertex: SHELL_VERTEX.replace("p.y*=uH;", "p.y*=uR;"),
  fragment: /* glsl */ `
varying vec3 vP;varying vec3 vN;varying float vZ;varying vec3 vL;uniform float uAge;uniform float uGain;
void main(){float f=pow(max(dot(normalize(vN),normalize(cameraPosition-vP)),0.),1.5);
 float a=f*softDepth(vZ,1.2)*(1.-smoothstep(0.,.5,uAge))*step(0.,uAge)*uGain;
 gl_FragColor=vec4(ramp3(.6+.2*f)*a*.9,a);}`,
};

/** Ground quads: SDF decals on a plane in the stage's frame. */
const GROUND_VERTEX = /* glsl */ `
varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`;

/** Anticipation: the ground rune, SDF rings, ticks, a rotating triangle and an inner flower. */
export const RUNE = {
  vertex: GROUND_VERTEX,
  fragment: /* glsl */ `
varying vec2 vUv;uniform float uT;uniform float uImpactAt;
void main(){vec2 p=(vUv-.5)*16.;float r=length(p);float a=length(p)>1e-4?atan(p.y,p.x):0.;
 float ring=smoothstep(.12,0.,abs(r-5.5))+.6*smoothstep(.07,0.,abs(r-4.7));
 float ticks=smoothstep(.25,.0,abs(fract((a+uT*.6)*12./6.2831)-.5)-.38)*smoothstep(.5,0.,abs(r-6.2));
 float tri=0.;for(int k=0;k<3;k++){float aa=a-float(k)*2.0944-uT*.4;float rr=r*cos(mod(aa+1.0472,2.0944)-1.0472);tri=max(tri,smoothstep(.1,0.,abs(rr-3.2)));}
 float inner=smoothstep(.45,0.,abs(r-2.1+.25*sin(a*8.-uT*3.)));
 float v=clamp(ring+ticks+tri*.8+inner*.7,0.,1.)*(.35+.65*fbm(vec3(p*.8,uT)));
 float al=v*smoothstep(0.,.5,uT)*(1.-smoothstep(uImpactAt-.25,uImpactAt,uT))*step(r,7.5);
 gl_FragColor=vec4(ramp3(.3+.7*v)*al,al);}`,
};

/** Impact: the expanding ground shock ring (SDF plus noise). */
export const SHOCK = {
  vertex: GROUND_VERTEX,
  fragment: /* glsl */ `
varying vec2 vUv;uniform float uAge;
void main(){vec2 p=(vUv-.5)*60.;float r=length(p);float R=uAge*18.*(1.-.5*uAge);
 float w=1.3*(1.-clamp(uAge/1.,0.,1.))+.25;float ring=smoothstep(w,0.,abs(r-R));
 float v=ring*(.55+.8*fbm(vec3(p*.35,uAge*2.)));float a=v*step(0.,uAge)*(1.-smoothstep(.5,1.,uAge));
 gl_FragColor=vec4(ramp3(clamp(v,0.,1.))*a*1.2,a);}`,
};

/** Linger: the soot disc and the molten crack network (voronoi edges) that cools orange to dark. */
export const SCORCH = {
  vertex: GROUND_VERTEX,
  fragment: /* glsl */ `
varying vec2 vUv;uniform float uAge;
void main(){vec2 p=(vUv-.5)*22.;float r=length(p);float edge=voronoiEdge(p*.9+vec2(3.)).y;
 float crack=1.-smoothstep(0.,.14,edge);float reach=(1.-smoothstep(2.,8.,r))*smoothstep(0.,.5,uAge);
 float soot=(1.-smoothstep(3.,9.5,r+3.*fbm(vec3(p*.3,1.))))*smoothstep(0.,.3,uAge);
 float heat=1.-smoothstep(.5,4.2,uAge);float seam=crack*reach;
 vec3 c=ramp3(heat*.85)*seam*(.3+heat*.9);float fade=1.-smoothstep(4.1,4.5,uAge);
 float a=clamp(soot*.92+seam,0.,1.)*step(0.,uAge)*fade;
 gl_FragColor=vec4(mix(vec3(.02,.015,.015),c,seam),a);}`,
};

/** Particles: instanced rock chunks, ballistic in the vertex shader, cooling from glowing to basalt. */
export const DEBRIS = {
  vertex: /* glsl */ `
attribute vec4 aSeed;uniform float uAge;uniform float uSpeed;uniform float uSize;
varying vec3 vN;varying float vLife;varying vec3 vW;
mat3 rotAxis(vec3 ax,float a){ax=normalize(ax);float s=sin(a),c=cos(a),t=1.-c;
 return mat3(t*ax.x*ax.x+c,t*ax.x*ax.y+s*ax.z,t*ax.x*ax.z-s*ax.y,t*ax.x*ax.y-s*ax.z,t*ax.y*ax.y+c,t*ax.y*ax.z+s*ax.x,t*ax.x*ax.z+s*ax.y,t*ax.y*ax.z-s*ax.x,t*ax.z*ax.z+c);}
void main(){vec3 r=hash13(aSeed.x*91.7);float ang=r.x*6.2831;float el=.35+.9*r.y;
 vec3 dir=normalize(vec3(cos(ang)*cos(el),sin(el),sin(ang)*cos(el)));
 float sp=uSpeed*(.45+.9*aSeed.y);float t=max(uAge,0.);
 vec3 p=dir*sp*t*(1.-.18*t);p.y=dir.y*sp*t-4.9*t*t;
 if(p.y<0.){p.y=-p.y*.35;}p.y=max(p.y,.05);
 vLife=clamp(t/(1.2+aSeed.z),0.,1.);
 float sc=uSize*(.5+aSeed.w)*(1.-smoothstep(.75,1.,vLife))*step(0.,uAge);
 mat3 R=rotAxis(r+vec3(.01),t*(4.+8.*aSeed.z));vN=R*normal;
 vec4 w=modelMatrix*vec4(p+R*position*sc,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragment: /* glsl */ `
varying vec3 vN;varying float vLife;varying vec3 vW;
void main(){vec3 N=normalize(vN);float l=.25+.75*max(dot(N,${LIGHT_DIR}),0.);
 float hot=1.-smoothstep(.0,.8,vLife*1.6);float vein=smoothstep(.55,.9,vnoise(vW*2.5));
 vec3 c=vec3(.1,.075,.065)*(.4+l)+ramp3(.35+.3*hot)*hot*vein*.9;gl_FragColor=vec4(c,1.);}`,
};

/** Particles: instanced ember billboards with an SDF glow, drift and drag in the vertex shader. */
export const EMBERS = {
  vertex: /* glsl */ `
attribute vec4 aSeed;varying vec2 vUv;varying float vLife;varying vec4 vS;uniform float uAge;
void main(){vS=aSeed;vUv=uv;vec3 r=hash13(aSeed.x*53.1);float t=max(uAge,0.);float ang=r.x*6.2831;float spd=3.+r.y*13.;
 float life=1.2+aSeed.z*3.2;vLife=clamp(t/life,0.,1.);
 vec3 p=vec3(cos(ang),0.,sin(ang))*spd*t*(1.-.35*t/life)+vec3(0.,(2.+r.z*8.)*t-1.4*t*t,0.);p.y=max(p.y,.05);
 p+=vec3(sin(t*3.+r.x*9.),0.,cos(t*2.7+r.y*9.))*.35*t;
 vec4 mv=viewMatrix*modelMatrix*vec4(p,1.);mv.xy+=position.xy*.22*(1.-vLife)*step(0.,uAge);gl_Position=projectionMatrix*mv;}`,
  fragment: /* glsl */ `
varying vec2 vUv;varying float vLife;varying vec4 vS;
void main(){float d=length(vUv-.5)*2.;float core=smoothstep(1.,0.,d);
 float a=core*core*(1.-vLife)*(.6+.4*sin(vLife*40.*vS.x));
 gl_FragColor=vec4(ramp3(.55+.45*(1.-vLife))*a*2.2,a);}`,
};

/** Daylight contrast: a dark smoke plume (the baked smoke flipbook, charcoal, normal blend) under the fire. */
export const SMOKE = {
  vertex: /* glsl */ `
varying vec2 vUv;varying float vZ;uniform float uAge;
void main(){vUv=uv;float t=max(uAge,0.);vec4 mv=viewMatrix*modelMatrix*vec4(0.,3.+t*3.5,0.,1.);
 mv.xy+=position.xy*mix(5.,13.,1.-pow(max(1.-clamp(t/1.,0.,1.),0.),2.))*step(0.,uAge);vZ=mv.z;gl_Position=projectionMatrix*mv;}`,
  fragment: /* glsl */ `
varying vec2 vUv;varying float vZ;uniform float uAge;uniform float uRow;uniform float uActive;
void main(){float cov=flipCover(vUv,uRow,uAge/uActive);
 float a=clamp(cov*2.,0.,1.)*softDepth(vZ,2.)*(1.-smoothstep(.55,1.,uAge/uActive))*step(0.,uAge)*.95;
 gl_FragColor=vec4(vec3(.035,.03,.03),a);}`,
};
