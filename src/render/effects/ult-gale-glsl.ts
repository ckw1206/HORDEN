/**
 * `render/effects/ult-gale-glsl` — the shaders of Quickening Gale's layers (`23` §5.2): two
 * counter-rotating funnel shells, a narrow core column, the dust skirt, the ground rune and gust
 * rings, and the instanced orbiting leaves. L4, headless (strings). Layers share the stage's
 * ramp, noise and soft-depth chunks (`ult-glsl`); the group sits on the caster.
 *
 * `uT` is the age since the cast, `uAge` the age since the funnel formed (negative before),
 * `uKeep` the share of the funnel's height still standing (it thins from the top).
 */

/** The funnel shells: helical fbm bands on the tapered mesh, thinner where the view looks straight through. */
export const FUNNEL = {
  vertex: /* glsl */ `
varying vec3 vP;varying vec3 vN;varying float vZ;varying float vH;varying vec3 vL;uniform float uHeight;
void main(){vL=position;vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;vH=(w.y-modelMatrix[3].y)/uHeight;
 vN=normalize(mat3(modelMatrix)*normal);vec4 mv=viewMatrix*w;vZ=mv.z;gl_Position=projectionMatrix*mv;}`,
  fragment: /* glsl */ `
varying vec3 vP;varying vec3 vN;varying float vZ;varying float vH;varying vec3 vL;
uniform float uT;uniform float uKeep;uniform float uDir;uniform float uGain;uniform float uBands;
void main(){float h=clamp(vH,0.,1.);
 float ang=(length(vL.xz)>1e-4?atan(vL.z,vL.x):0.)*uDir;
 float bands=.5+.5*sin(ang*uBands+h*9.-uT*5.*uDir);
 float n=fbm(vec3(ang*2.,h*6.-uT*2.4,uT*.5));
 float v=clamp(bands*.55+n*.75-.2,0.,1.);
 float ndv=abs(dot(normalize(vN),normalize(cameraPosition-vP)));
 float rim=pow(max(1.-ndv,0.),1.4);
 float th=uKeep*1.25;float keep=1.-smoothstep(th-.25,th,h);
 float a=smoothstep(.12,.65,v)*(.3+.7*rim)*softDepth(vZ,2.)*keep*uGain;
 vec3 col=mix(uRim*.85,ramp3(.3+v*.6),smoothstep(.25,.85,v));
 gl_FragColor=vec4(col*.8,min(a*1.5,.95));}`,
};

/** The inner funnel's bright core: a narrow HDR column with upward-scrolling streaks. */
export const CORE = {
  vertex: /* glsl */ `
varying vec3 vP;varying vec3 vN;varying float vZ;varying float vH;varying vec3 vL;uniform float uHeight;
void main(){vL=position;vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;vH=(w.y-modelMatrix[3].y)/uHeight;
 vN=normalize(mat3(modelMatrix)*normal);vec4 mv=viewMatrix*w;vZ=mv.z;gl_Position=projectionMatrix*mv;}`,
  fragment: /* glsl */ `
varying vec3 vP;varying vec3 vN;varying float vZ;varying float vH;varying vec3 vL;
uniform float uT;uniform float uKeep;uniform float uGain;
void main(){float h=clamp(vH,0.,1.);
 float ang=length(vL.xz)>1e-4?atan(vL.z,vL.x):0.;
 float n=fbm(vec3(ang*3.,h*8.-uT*6.,uT));
 float ndv=abs(dot(normalize(vN),normalize(cameraPosition-vP)));
 float th=uKeep*1.25;float keep=1.-smoothstep(th-.25,th,h);
 float a=smoothstep(.3,.8,n)*(.3+.7*ndv)*(1.-.6*h)*softDepth(vZ,1.5)*keep*uGain;
 gl_FragColor=vec4(ramp3(.75+.25*n)*a*1.4,a);}`,
};

/** The dust skirt at the funnel's foot: a camera-facing baked smoke flipbook, lit pale, normally blended. */
export const SKIRT = {
  vertex: /* glsl */ `
varying vec2 vUv;varying float vZ;uniform float uSize;
void main(){vUv=uv;vec4 mv=viewMatrix*modelMatrix*vec4(0.,1.6,0.,1.);mv.xy+=position.xy*uSize;vZ=mv.z;gl_Position=projectionMatrix*mv;}`,
  fragment: /* glsl */ `
varying vec2 vUv;varying float vZ;uniform float uT;uniform float uRow;uniform float uGain;
void main(){float cov=flipCover(vUv,uRow,fract(uT*.45));
 float a=clamp(cov*1.4,0.,1.)*softDepth(vZ,2.)*uGain*.7;
 gl_FragColor=vec4(vec3(.66,.72,.7),a);}`,
};

/** Ground: the gathering rune ring, the swirling dust disc under the funnel and the final gust ring. */
export const GALE_GROUND = {
  vertex: /* glsl */ `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`,
  fragment: /* glsl */ `
varying vec2 vUv;uniform float uT;uniform float uAge;uniform float uImpactAt;uniform float uActive;uniform float uLinger;
void main(){vec2 p=(vUv-.5)*24.;float r=length(p);float a=length(p)>1e-4?atan(p.y,p.x):0.;
 float ring=smoothstep(.14,0.,abs(r-4.))+.5*smoothstep(.08,0.,abs(r-3.3));
 float ticks=smoothstep(.25,0.,abs(fract((a+uT*.9)*10./6.2831)-.5)-.36)*smoothstep(.5,0.,abs(r-4.7));
 float gather=smoothstep(0.,.4,uT)*(1.-smoothstep(uImpactAt-.1,uImpactAt+.5,uT));
 float swirl=fbm(vec3(cos(a+uT*3.)*r*.45,sin(a+uT*3.)*r*.45,uT*.8));
 float dust=(1.-smoothstep(2.,6.5,r))*swirl*smoothstep(uImpactAt-.3,uImpactAt+.2,uT)*(1.-smoothstep(uActive,uLinger,uAge))*1.3;
 float R2=4.+max(uAge-uActive,0.)*9.;
 float gust=smoothstep(.55,0.,abs(r-R2))*step(uActive,uAge)*(1.-smoothstep(uActive,uLinger,uAge));
 float v=clamp((ring+ticks)*gather+gust,0.,1.);
 float al=clamp(v+dust*.9,0.,1.);
 gl_FragColor=vec4(mix(vec3(.3,.38,.34)*dust,ramp3(.4+.6*v)*v,step(.001,v)),al);}`,
};

/** Instanced leaves orbiting the funnel at different heights, tumbling, in the vertex shader. */
export const LEAVES = {
  vertex: /* glsl */ `
attribute vec4 aSeed;uniform float uT;uniform float uHeight;uniform float uRise;uniform float uKeep;
varying float vShade;varying float vLife;
void main(){float h=aSeed.x;float spd=.7+aSeed.z;
 float ang=aSeed.y*6.2831+uT*(2.2+2.6*spd)*(1.1-h*.4);
 float rad=(.9+h*4.8)*(.7+.5*aSeed.w)*uRise;
 vec3 c=vec3(cos(ang)*rad,h*uHeight*uRise+sin(uT*3.+aSeed.y*9.)*.4,sin(ang)*rad);
 float sa=uT*(4.+5.*aSeed.z)+aSeed.w*6.2831;float ca=cos(sa),sn=sin(sa);
 vec3 q=position*1.9;q=vec3(q.x*ca-q.z*sn,q.y,q.x*sn+q.z*ca);
 float sb=uT*3.+aSeed.x*6.;q=vec3(q.x,q.y*cos(sb)-q.z*sin(sb),q.y*sin(sb)+q.z*cos(sb));
 float th=uKeep*1.25;float keep=1.-smoothstep(th-.25,th,h);
 vShade=.45+.55*max(dot(normalize(normal),normalize(vec3(.3,.9,.4))),0.);vLife=keep*smoothstep(0.,.2,uRise);
 gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(c+q*vLife,1.);}`,
  fragment: /* glsl */ `
varying float vShade;varying float vLife;
void main(){vec3 c=mix(vec3(.28,.32,.1),vec3(.38,.5,.2),vShade)*vShade;gl_FragColor=vec4(c,1.);}`,
};
