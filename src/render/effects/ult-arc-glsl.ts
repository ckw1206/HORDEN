/**
 * `render/effects/ult-arc-glsl` — the shaders of Sundering Arc's layers (`23` §5.3): the cone
 * warning, the instanced crescents, the fissure network, the dust plume and the thrown slabs.
 * L4, headless (strings). The group sits on the caster with local +z along the cast's aim; the
 * cone is 140 degrees (70 either side of +z, `ARC_HALF_RAD`) out to `ARC_REACH_M`.
 *
 * `uT` is the age since the cast, `uAge` the age since the crescents land (negative before).
 */

export const ARC_HALF_RAD = 1.2217;
export const ARC_REACH_M = 8;

const ANGLE = `float ang=length(p)>1e-4?atan(p.x,-p.y):0.;`;

/** Anticipation: the cone's two edges and the far arc glow on the ground until the strike. */
export const WARN = {
  vertex: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`,
  fragment: /* glsl */ `
varying vec2 vUv;uniform float uT;uniform float uImpactAt;
void main(){vec2 p=(vUv-.5)*20.;float r=length(p);${ANGLE}
 float inside=1.-smoothstep(${ARC_HALF_RAD.toFixed(4)},${(ARC_HALF_RAD + 0.06).toFixed(4)},abs(ang));
 float edge=smoothstep(.1,0.,abs(abs(ang)-${ARC_HALF_RAD.toFixed(4)}))*step(r,${(ARC_REACH_M + 0.1).toFixed(1)});
 float far=smoothstep(.14,0.,abs(r-${ARC_REACH_M.toFixed(1)}))*inside;
 float fill=inside*(1.-smoothstep(4.,${ARC_REACH_M.toFixed(1)},r))*.22;
 float amp=smoothstep(0.,.25,uT)*(1.-smoothstep(uImpactAt-.1,uImpactAt,uT))*(.65+.35*sin(uT*20.));
 float v=clamp(edge+far+fill,0.,1.)*amp;
 gl_FragColor=vec4(ramp3(.45+.55*v)*v,v);}`,
};

/** Five crescents (the built mesh) tearing across the cone, dark-rimmed with a white-hot centre. */
export const CRESCENT = {
  vertex: /* glsl */ `
attribute vec4 aSeed;uniform float uT;uniform float uCast;uniform float uSweep;
varying vec3 vN;varying vec3 vP;varying vec3 vL;varying float vLife;varying vec2 vUv;
void main(){vUv=uv;float d=aSeed.x*.16;float k=clamp((uT-uCast-d)/uSweep,0.,1.);k=1.-pow(max(1.-k,0.),2.);
 float s=(.5+.6*aSeed.w)*(.55+.45*k);float z=mix(1.2,6.5+2.5*aSeed.y,k);
 float x=(aSeed.z-.5)*z*1.3;float roll=(aSeed.y-.5)*.9;
 vec3 q=position*s;q=vec3(q.x*cos(roll)-q.y*sin(roll),q.x*sin(roll)+q.y*cos(roll),q.z);
 vec3 c=vec3(x,-1.4*s,z);vL=position;vN=normalize(mat3(modelMatrix)*normal);
 vec4 w=modelMatrix*vec4(c+q,1.);vP=w.xyz;
 vLife=smoothstep(0.,.08,k)*step(uCast+d,uT);
 gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragment: /* glsl */ `
varying vec3 vN;varying vec3 vP;varying vec3 vL;varying float vLife;varying vec2 vUv;uniform float uT;uniform float uAge;
void main(){float n=fbm(vL*vec3(1.2,1.2,3.)+vec3(0.,0.,uT*2.));
 float e=clamp((vUv.y-.25)/.75,0.,1.);float mid=min(e,1.-e)*2.;
 vec3 c=mix(uRim*.55,ramp3(.5+.15*n)*.9,smoothstep(.08,.4,mid));
 c=mix(c,ramp3(1.)*1.5,smoothstep(.72,.95,mid));
 float fade=1.-smoothstep(0.,.35,max(uAge,0.));
 gl_FragColor=vec4(c,vLife*fade);}`,
};

/** The fissure network along the cone: voronoi cracks that glow, then dim to a dark seam. */
export const FISSURE = {
  vertex: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`,
  fragment: /* glsl */ `
varying vec2 vUv;uniform float uAge;uniform float uLinger;
void main(){vec2 p=(vUv-.5)*22.;float r=length(p);${ANGLE}
 float cone=1.-smoothstep(${ARC_HALF_RAD.toFixed(4)},${(ARC_HALF_RAD + 0.08).toFixed(4)},abs(ang));
 float edge=voronoiEdge(vec2(p.x,-p.y)*.7+vec2(3.)).y;float crack=1.-smoothstep(0.,.16,edge);
 float reach=1.-smoothstep(uAge*45.,uAge*45.+2.,r);
 float scar=cone*(1.-smoothstep(6.,9.5,r))*reach*smoothstep(0.,.12,uAge);
 float heat=1.-smoothstep(.2,uLinger,uAge);float seam=crack*scar;
 vec3 c=ramp3(.2+heat*.65)*seam*(.35+heat*1.1);
 float a=clamp(scar*.5+seam,0.,1.)*step(0.,uAge)*(1.-smoothstep(uLinger-.3,uLinger,uAge));
 gl_FragColor=vec4(mix(vec3(.03,.03,.035),c,seam),a);}`,
};

/** Ten dust puffs rolling out along the cone: the baked smoke flipbook, lit pale and normally blended. */
export const PLUME = {
  vertex: /* glsl */ `
attribute vec4 aSeed;uniform float uAge;varying vec2 vUv;varying float vZ;varying float vK;
void main(){vUv=uv;float d=aSeed.w*.2;float k=clamp((uAge-d)/1.1,0.,1.);vK=k;
 float z=1.5+aSeed.x*6.5;float x=(aSeed.y-.5)*2.*z*1.2;
 vec3 c=vec3(x,.6+aSeed.z*1.4+k*1.2,z);
 vec4 mv=viewMatrix*modelMatrix*vec4(c,1.);mv.xy+=position.xy*(2.2+2.4*aSeed.z)*(.4+.6*k)*step(0.,uAge);
 vZ=mv.z;gl_Position=projectionMatrix*mv;}`,
  fragment: /* glsl */ `
varying vec2 vUv;varying float vZ;varying float vK;uniform float uRow;uniform float uAge;uniform float uLinger;
void main(){float cov=flipCover(vUv,uRow,vK);
 float a=clamp(cov*1.5,0.,1.)*softDepth(vZ,2.)*(1.-smoothstep(.55,1.,vK))*step(0.,uAge)*.8;
 gl_FragColor=vec4(vec3(.62,.63,.66)*(.6+.4*cov),a);}`,
};

/** Twelve rock slabs thrown from the fissure: ballistic in the vertex shader, lit basalt. */
export const SLABS = {
  vertex: /* glsl */ `
attribute vec4 aSeed;uniform float uAge;varying vec3 vN;varying vec3 vP;
mat3 rotAxis(vec3 ax,float a){ax=normalize(ax);float s=sin(a),c=cos(a),t=1.-c;
 return mat3(t*ax.x*ax.x+c,t*ax.x*ax.y+s*ax.z,t*ax.x*ax.z-s*ax.y,t*ax.x*ax.y-s*ax.z,t*ax.y*ax.y+c,t*ax.y*ax.z+s*ax.x,t*ax.x*ax.z+s*ax.y,t*ax.y*ax.z-s*ax.x,t*ax.z*ax.z+c);}
void main(){float t=max(uAge-aSeed.w*.12,0.);
 float z0=1.+aSeed.x*6.;float x0=(aSeed.y-.5)*z0*1.4;
 vec3 v=vec3((aSeed.y-.5)*3.,5.+6.*aSeed.z,1.5+3.*aSeed.x);
 vec3 p=vec3(x0,.2,z0)+v*t;p.y=.2+v.y*t-4.9*t*t;
 if(p.y<.1){p.y=.1+(.1-p.y)*.25;}
 float sc=(.5+aSeed.z*.7)*smoothstep(0.,.05,uAge)*(1.-smoothstep(.8,1.3,t));
 mat3 R=rotAxis(vec3(aSeed.x+.1,aSeed.y+.1,aSeed.z+.1),t*(3.+6.*aSeed.w));vN=R*normal;
 vec4 w=modelMatrix*vec4(p+R*position*sc,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragment: /* glsl */ `
varying vec3 vN;varying vec3 vP;
void main(){float l=.3+.7*max(dot(normalize(vN),normalize(vec3(.3,.9,.4))),0.);
 float fr=pow(max(1.-abs(dot(normalize(vN),normalize(cameraPosition-vP))),0.),2.);
 gl_FragColor=vec4(vec3(.17,.18,.2)*l+ramp3(.55)*fr*.45+uRim*.12,1.);}`,
};
