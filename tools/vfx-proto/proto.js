// Prototype of the redesigned skill VFX (spec 23): mage meteor ultimate + frost shard.
// Layers: core / flow shell / environment; 3-stop ramps; soft depth; distortion + bloom post;
// instanced GPU debris/embers; baked flipbook grayscale fed through the ramp (hybrid rule).
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { GLSL_COMMON, GLSL_DEPTH, makeShared, mat, clamp01, ease, disposeTree } from "./common.js";

const params = new URLSearchParams(location.search);
const FX = params.get("fx") ?? "meteor";
const W = Number(params.get("w") ?? 1280), H = Number(params.get("h") ?? 720);

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
document.body.appendChild(renderer.domElement);

const shared = makeShared();
shared.uRes.value.set(W, H);
const scene = new THREE.Scene();
const opaque = new THREE.Group();
const vfx = new THREE.Group();
scene.add(opaque, vfx);
const camera = new THREE.PerspectiveCamera(52, W / H, 0.1, 200);
shared.uNear.value = camera.near; shared.uFar.value = camera.far;

const rtDepth = new THREE.WebGLRenderTarget(W, H, { depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType) });
const rtScene = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
shared.uDepth.value = rtDepth.depthTexture;

// ---- shared ramps (Rim / Body / Hot core) as GLSL snippets per element ----
const FIRE = `vec3 ramp(float x){return ramp4(x,vec3(.10,.02,.01),vec3(1.,.28,.04)*1.6,vec3(1.,.55,.10)*2.,vec3(1.,.9,.55)*3.5);}`;
const ICE  = `vec3 ramp(float x){return ramp4(x,vec3(.02,.10,.30),vec3(.10,.55,1.)*1.4,vec3(.5,.85,1.)*1.8,vec3(.9,1.,1.)*3.2);}`;

// ---- world: ground, props, caster ----
const groundMat = mat(shared, { uGlowPos: { value: new THREE.Vector3(0, 0, 0) }, uGlowCol: { value: new THREE.Color(1, .4, .1) }, uGlow: { value: 0 } },
`varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
`varying vec3 vW;uniform vec3 uGlowPos;uniform vec3 uGlowCol;uniform float uGlow;${GLSL_COMMON}
void main(){float n=fbm(vW*.35);float n2=vnoise(vW*2.2);vec3 c=mix(vec3(.17,.30,.12),vec3(.30,.42,.16),n)*(.85+.3*n2);
 float g=uGlow/(1.+.5*dot(vW.xz-uGlowPos.xz,vW.xz-uGlowPos.xz));c+=uGlowCol*g;c=mix(c,vec3(.55,.36,.30),smoothstep(60.,220.,length(vW.xz)));gl_FragColor=vec4(c,1.);}`,
{ additive: false, depthWrite: true, transparent: false });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), groundMat);
opaque.add(ground);

const sky = new THREE.Mesh(new THREE.SphereGeometry(150, 24, 12), mat(shared, {}, `varying vec3 vD;void main(){vD=normalize(position);gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`, `varying vec3 vD;void main(){float h=clamp(vD.y,0.,1.);vec3 c=mix(vec3(.55,.36,.30),vec3(.05,.09,.24),pow(h,.55));gl_FragColor=vec4(c,1.);}`, { additive: false, depthWrite: false, transparent: false, side: THREE.BackSide }));
sky.renderOrder = -1; opaque.add(sky);
const propMat = mat(shared, { uCol: { value: new THREE.Color(.25, .2, .3) } },
`varying vec3 vN;varying vec3 vW;void main(){vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
`varying vec3 vN;varying vec3 vW;uniform vec3 uCol;void main(){float l=.35+.65*max(0.,dot(normalize(vN),normalize(vec3(.4,1.,.3))));gl_FragColor=vec4(uCol*l,1.);}`,
{ additive: false, depthWrite: true, transparent: false });
function prop(geo, x, z, col, y = 0) { const m = new THREE.Mesh(geo, propMat.clone()); m.material.uniforms.uCol.value.set(col); m.position.set(x, y, z); opaque.add(m); return m; }
const capsule = new THREE.CapsuleGeometry(.35, 1.0, 4, 10);
const mage = prop(capsule, FX === "meteor" ? 5 : -6, FX === "meteor" ? 4 : 0, 0x6a4fc0, .85);
if (FX === "meteor") {
  for (let i = 0; i < 22; i++) { const a = i * 2.399, r = 3.2 + (i % 5) * 1.5; prop(capsule, Math.cos(a) * r, Math.sin(a) * r - 1, 0x7d3b2e, .85).scale.setScalar(.8 + (i % 3) * .12); }
  prop(new THREE.ConeGeometry(1.2, 4, 7), -9, -4, 0x1e4a2a, 2); prop(new THREE.ConeGeometry(1.4, 5, 7), 11, -6, 0x1b4426, 2.5);
} else {
  const tgt = prop(capsule, 6, 0, 0x7d3b2e, .85); tgt.scale.setScalar(1.15);
  prop(new THREE.ConeGeometry(1.2, 4, 7), 2, -5, 0x1e4a2a, 2);
}

// ---- helpers: instanced billboard + instanced mesh particle systems ----
function billboards(count, uniforms, vertBody, fragBody, additive = true) {
  const g = new THREE.InstancedBufferGeometry();
  const q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute("position", q.attributes.position); g.setAttribute("uv", q.attributes.uv);
  const seeds = new Float32Array(count * 4); for (let i = 0; i < count * 4; i++) seeds[i] = Math.random();
  g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 4)); g.instanceCount = count;
  const m = mat(shared, uniforms,
`attribute vec4 aSeed;varying vec2 vUv;varying float vZ;varying float vLife;varying vec4 vS;${GLSL_COMMON}
${vertBody}`,
`varying vec2 vUv;varying float vZ;varying float vLife;varying vec4 vS;${GLSL_COMMON}${GLSL_DEPTH}
${fragBody}`, { additive });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; vfx.add(mesh); return m;
}
function debrisMesh(count, geo, uniforms, frag) {
  const g = new THREE.InstancedBufferGeometry(); g.index = geo.index;
  g.setAttribute("position", geo.attributes.position); g.setAttribute("normal", geo.attributes.normal);
  const seeds = new Float32Array(count * 4); for (let i = 0; i < count * 4; i++) seeds[i] = Math.random();
  g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seeds, 4)); g.instanceCount = count;
  const m = mat(shared, uniforms, `attribute vec4 aSeed;uniform float uAge;uniform vec3 uOrigin;uniform float uSpeed;uniform float uSize;varying vec3 vN;varying float vLife;varying float vZ;varying vec3 vW;varying vec4 vS;${GLSL_COMMON}
mat3 rotAxis(vec3 ax,float a){ax=normalize(ax);float s=sin(a),c=cos(a),t=1.-c;return mat3(t*ax.x*ax.x+c,t*ax.x*ax.y+s*ax.z,t*ax.x*ax.z-s*ax.y,t*ax.x*ax.y-s*ax.z,t*ax.y*ax.y+c,t*ax.y*ax.z+s*ax.x,t*ax.x*ax.z+s*ax.y,t*ax.y*ax.z-s*ax.x,t*ax.z*ax.z+c);}
void main(){vS=aSeed;vec3 r=hash13(aSeed.x*91.7);float ang=r.x*6.2831;float el=.35+.9*r.y;vec3 dir=normalize(vec3(cos(ang)*cos(el),sin(el),sin(ang)*cos(el)));
 float sp=uSpeed*(.45+.9*aSeed.y);float t=max(uAge,0.);vec3 p=uOrigin+dir*sp*t*(1.-.18*t);p.y=uOrigin.y+dir.y*sp*t-4.9*t*t;
 if(p.y<0.){p.y=-p.y*.35;} p.y=max(p.y,.05);
 vLife=clamp(t/(1.2+aSeed.z),0.,1.);float sc=uSize*(.5+aSeed.w)*(1.-smoothstep(.75,1.,vLife))*step(0.,uAge);
 mat3 R=rotAxis(r,t*(4.+8.*aSeed.z));vec3 lp=R*position*sc;vN=R*normal;vec4 w=vec4(p+lp,1.);vW=w.xyz;vec4 mv=viewMatrix*w;vZ=mv.z;gl_Position=projectionMatrix*mv;}`,
 `varying vec3 vN;varying float vLife;varying float vZ;varying vec3 vW;varying vec4 vS;${GLSL_COMMON}${GLSL_DEPTH}${frag}`, { additive: false, depthWrite: true, transparent: false });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; vfx.add(mesh); return m;
}
const chunkGeo = (() => { const g = new THREE.IcosahedronGeometry(.28, 0).toNonIndexed(); g.computeVertexNormals(); return g; })();

// ---- flipbook (baked in Blender): its grayscale feeds the ramp ----
const flip = new THREE.TextureLoader().load("/src/render/effects/assets/flipbook/flipbook.png");
flip.colorSpace = THREE.NoColorSpace; flip.minFilter = THREE.LinearFilter;

// =============================== METEOR ===============================
function buildMeteor() {
  const land = new THREE.Vector3(0, 0, 0), start = new THREE.Vector3(-9, 22, -10);
  const u = { uAge: { value: 0 }, uHeat: { value: 0 }, uFade: { value: 1 }, uOrigin: { value: new THREE.Vector3(0, .5, 0) } };
  const T = { impact: 1.45 };
  const dir = land.clone().sub(start).normalize();

  // Core: cratered rock, ridged-noise lava seams through the fire ramp
  const rockMat = mat(shared, { uHeat: u.uHeat }, `varying vec3 vP;varying vec3 vObj;uniform float uHeat;${GLSL_COMMON}
void main(){vec3 p=position;float n=fbm(p*1.6+3.)*.75+fbm(p*5.)*.25;vec3 q=p*(1.+.28*(n-.5)-.12*smoothstep(.55,.7,vnoise(p*2.1)));vObj=p;vec4 w=modelMatrix*vec4(q,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
`varying vec3 vP;varying vec3 vObj;uniform float uHeat;${GLSL_COMMON}${FIRE}
void main(){vec3 N=normalize(cross(dFdx(vP),dFdy(vP)));float seam=1.-abs(fbm(vObj*2.3)*2.-1.);seam=smoothstep(.965-.07*uHeat,.995,seam);
 float l=.25+.75*max(0.,dot(N,normalize(vec3(.3,.9,.4))));vec3 basalt=vec3(.10,.08,.08)*(.6+l);
 float rim=pow(1.-max(0.,dot(N,normalize(cameraPosition-vP))),2.);vec3 c=basalt+ramp(clamp(seam*(.35+.65*uHeat)+rim*.5*uHeat,0.,1.))*(seam+rim*.35*uHeat);gl_FragColor=vec4(c,1.);}`,
{ additive: false, depthWrite: true, transparent: false });
  const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(2.1, 5), rockMat); opaque.add(rock);
  new GLTFLoader().load("/src/render/effects/assets/ultimates/meteor_rock.glb", (g) => { g.scene.traverse((o) => { if (o.isMesh) { const geo = o.geometry.clone(); geo.computeVertexNormals(); rock.geometry = geo; rockMat.vertexShader = rockMat.vertexShader.replace("vec3 q=p*(1.+.28*(n-.5)-.12*smoothstep(.55,.7,vnoise(p*2.1)));","vec3 q=p;"); rockMat.needsUpdate = true; } }); });

  // Flow shell: wake = flame cone with scrolling fbm through the ramp (soft depth)
  const wakeGeo = new THREE.ConeGeometry(1.0, 1, 40, 1, true).translate(0, .5, 0).rotateX(Math.PI / 2); // tip at +z? handled by orientation below
  const wakeMat = mat(shared, { uAge: u.uAge, uFade: u.uFade }, `varying vec2 vUv;varying vec3 vP;varying float vZ;varying vec3 vN;uniform float uFade;
void main(){vUv=uv;float len=24.;vec3 p=position;p.z*=len;p.xy*=2.1*(1.-uv.y*.0);vec4 w=modelMatrix*vec4(p,1.);vP=w.xyz;vN=normalize(mat3(modelMatrix)*normal);vec4 mv=viewMatrix*w;vZ=mv.z;gl_Position=projectionMatrix*mv;}`,
`varying vec2 vUv;varying vec3 vP;varying float vZ;varying vec3 vN;uniform float uAge;uniform float uFade;${GLSL_COMMON}${GLSL_DEPTH}${FIRE}
void main(){float along=vUv.y;/*0 at head,1 tail*/ float n=fbm(vec3(vUv.x*14.,along*5.+uAge*7.,uAge*1.3));
 float body=(1.-along)*(.45+.9*n);body=body-along*.65;float v=clamp(body*1.25,0.,1.);
 float fres=pow(max(0.,dot(normalize(vN),normalize(cameraPosition-vP))),.9);
 float a=smoothstep(0.,.35,v)*fres*softDepth(vZ,1.4)*uFade*2.2;gl_FragColor=vec4(ramp(v)*a,min(a,1.));}`, { side: THREE.DoubleSide });
  const wake = new THREE.Mesh(wakeGeo, wakeMat); vfx.add(wake);

  // Fireball: baked Blender explosion flipbook grayscale -> ramp, billboard, soft depth
  const fball = billboards(1, { uAge: u.uAge, uFlip: { value: flip }, uRow: { value: 2 }, uScale: { value: 1 } },
`uniform float uAge;uniform float uScale;void main(){vUv=uv;vec3 c=vec3(0.,2.4,0.);vec4 mv=viewMatrix*vec4(c,1.);float s=uScale*mix(4.,15.,1.-pow(1.-clamp(uAge/1.0,0.,1.),3.))*step(0.,uAge);mv.xy+=position.xy*s;vZ=mv.z;gl_Position=projectionMatrix*mv;}`,
`uniform float uAge;uniform sampler2D uFlip;uniform float uRow;${FIRE}
void main(){float f=clamp(uAge/1.3,0.,.999)*8.;float i0=floor(f),i1=min(i0+1.,7.);vec2 cell=vec2(1./8.,1./8.);
 vec2 uvA=(vec2(i0,7.-uRow)+vUv)*cell,uvB=(vec2(i1,7.-uRow)+vUv)*cell;
 vec4 ta=texture2D(uFlip,uvA),tb=texture2D(uFlip,uvB);float cov=mix(ta.r,tb.r,fract(f));
 float v=cov*(1.-smoothstep(.45,1.4,uAge));float a=clamp(cov*1.6,0.,1.)*softDepth(vZ,2.)*(1.-smoothstep(.9,1.5,uAge))*step(0.,uAge);
 gl_FragColor=vec4(ramp(v*.62)*a*.9,a);}`);
  // Core flash + pillar (procedural Fresnel shells)
  const shellVert = `varying vec3 vP;varying vec3 vN;varying float vZ;varying vec3 vL;uniform float uAge;uniform float uR;uniform float uH;void main(){vL=position;vec3 p=position;p.xz*=uR;p.y*=uH;vec4 w=modelMatrix*vec4(p,1.);vP=w.xyz;vN=normalize(mat3(modelMatrix)*normal);vec4 mv=viewMatrix*w;vZ=mv.z;gl_Position=projectionMatrix*mv;}`;
  const pillarMat = mat(shared, { uAge: u.uAge, uR: { value: 1 }, uH: { value: 1 } }, shellVert,
`varying vec3 vP;varying vec3 vN;varying float vZ;varying vec3 vL;uniform float uAge;${GLSL_COMMON}${GLSL_DEPTH}${FIRE}
void main(){float h=clamp(vP.y/14.,0.,1.);float n=fbm(vec3(vL.x*3.,vP.y*.45-uAge*6.,vL.z*3.));float life=1.-smoothstep(.5,2.6,uAge);
 float v=clamp((n*1.5-h*.75)*life+.05,0.,1.);float fres=pow(max(0.,dot(normalize(vN),normalize(cameraPosition-vP))),.7);
 float a=smoothstep(.12,.5,v)*fres*softDepth(vZ,1.8)*smoothstep(0.,.25,uAge)*(1.-h*.5);gl_FragColor=vec4(ramp(v)*a,a);}`, { side: THREE.DoubleSide });
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(.7, 1, 1, 36, 1, true).translate(0, .5, 0), pillarMat); vfx.add(pillar);
  const flashMat = mat(shared, { uAge: u.uAge, uR: { value: 1 }, uH: { value: 1 } }, shellVert.replace("p.y*=uH;", "p.y*=uR;"),
`varying vec3 vP;varying vec3 vN;varying float vZ;varying vec3 vL;uniform float uAge;${GLSL_COMMON}${GLSL_DEPTH}${FIRE}
void main(){float f=pow(max(0.,dot(normalize(vN),normalize(cameraPosition-vP))),1.5);float a=f*softDepth(vZ,1.2)*(1.-smoothstep(0.,.5,uAge))*step(0.,uAge);gl_FragColor=vec4(ramp(.6+.2*f)*a*.9,a);}`);
  const flash = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), flashMat); vfx.add(flash);

  // Environment: rune circle (anticipation), shock ring, scorch + cracks (linger), all SDF on ground quads
  const quad = (size, y) => new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2).translate(0, y, 0);
  const groundFx = (size, y, frag, extra = {}, additive = true) => { const m = mat(shared, { uAge: u.uAge, uFade: u.uFade, ...extra }, `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`,
    `varying vec2 vUv;uniform float uAge;uniform float uFade;${GLSL_COMMON}${FIRE}${frag}`, { additive, side: THREE.DoubleSide }); const mesh = new THREE.Mesh(quad(size, y), m); vfx.add(mesh); return m; };
  const rune = groundFx(16, .05, `uniform float uT;void main(){vec2 p=(vUv-.5)*16.;float r=length(p);float a=atan(p.y,p.x);
 float ring=smoothstep(.12,0.,abs(r-5.5))+.6*smoothstep(.07,0.,abs(r-4.7));float ticks=smoothstep(.25,.0,abs(fract((a+uT*.6)*12./6.2831)-.5)-.38)*smoothstep(.5,0.,abs(r-6.2));
 float tri=0.;for(int k=0;k<3;k++){float aa=a-float(k)*2.0944-uT*.4;float rr=r*cos(mod(aa+1.0472,2.0944)-1.0472);tri=max(tri,smoothstep(.1,0.,abs(rr-3.2)));}
 float inner=smoothstep(.45,0.,abs(r-2.1+.25*sin(a*8.-uT*3.)));float v=clamp(ring+ticks+tri*.8+inner*.7,0.,1.)*(.35+.65*fbm(vec3(p*.8,uT)));
 float a2=v*smoothstep(0.,.5,uT)*(1.-smoothstep(1.2,1.45,uT))*step(r,7.5);gl_FragColor=vec4(ramp(.3+.7*v)*a2,a2);}`, { uT: { value: 0 } });
  const shock = groundFx(60, .06, `void main(){vec2 p=(vUv-.5)*60.;float r=length(p);float R=uAge*30.*(1.-.25*uAge);float w=2.2*(1.-clamp(uAge/1.4,0.,1.))+.3;
 float ring=smoothstep(w,0.,abs(r-R));float n=fbm(vec3(p*.35,uAge*2.));float v=ring*(.55+.8*n);float a=v*step(0.,uAge)*(1.-smoothstep(.6,1.5,uAge));gl_FragColor=vec4(ramp(clamp(v,0.,1.))*a*1.2,a);}`);
  const scorch = groundFx(22, .035, `void main(){vec2 p=(vUv-.5)*22.;float r=length(p);float v2=voronoiEdge(p*.9+vec2(3.)).y;float crack=1.-smoothstep(0.,.14,v2);
 float reach=smoothstep(8.,2.,r)*smoothstep(0.,.5,uAge);float soot=smoothstep(9.5,3.,r+3.*fbm(vec3(p*.3,1.)))*smoothstep(0.,.6,uAge);
 float cool=1.-smoothstep(.8,4.2,uAge);float glow=crack*reach*cool;vec3 c=ramp(clamp(glow,0.,1.))*glow*1.4;float a=clamp(soot*.75+glow,0.,1.)*step(0.,uAge);
 gl_FragColor=vec4(mix(vec3(0.),c,glow)+vec3(.0),a);}`, {}, false);
  scorch.blending = THREE.NormalBlending;

  // Debris (instanced chunks) + embers (instanced billboards), all ballistic in the vertex shader
  const debris = debrisMesh(44, chunkGeo, { uAge: u.uAge, uOrigin: u.uOrigin, uSpeed: { value: 11 }, uSize: { value: 1.0 } },
`void main(){vec3 N=normalize(vN);float l=.25+.75*max(0.,dot(N,normalize(vec3(.3,.9,.4))));float hot=1.-smoothstep(.0,.8,vLife*1.6);
 vec3 c=vec3(.12,.09,.08)*(.5+l)+ramp(hot)*hot*.9*(.3+.7*vnoise(vW*3.));gl_FragColor=vec4(c,1.);}`.replace("void main", `${FIRE}void main`));
  const embers = billboards(420, { uAge: u.uAge, uOrigin: u.uOrigin },
`uniform float uAge;uniform vec3 uOrigin;void main(){vS=aSeed;vUv=uv;vec3 r=hash13(aSeed.x*53.1);float t=max(uAge,0.)+aSeed.w*0.;float ang=r.x*6.2831;float spd=3.+r.y*13.;
 float life=1.2+aSeed.z*3.2;vLife=clamp(t/life,0.,1.);vec3 p=uOrigin+vec3(cos(ang),0.,sin(ang))*spd*t*(1.-.35*t/ (life))+vec3(0.,(2.+r.z*8.)*t-1.4*t*t,0.);p.y=max(p.y,.05)+0.;
 p+=vec3(sin(t*3.+r.x*9.),0.,cos(t*2.7+r.y*9.))*.35*t;vec4 mv=viewMatrix*vec4(p,1.);mv.xy+=position.xy*.22*(1.-vLife)*step(0.,uAge);vZ=mv.z;gl_Position=projectionMatrix*mv;}`,
`${FIRE}void main(){float d=length(vUv-.5)*2.;float core=smoothstep(1.,0.,d);float a=core*core*(1.-vLife)*(.6+.4*sin(vLife*40.*vS.x));
 gl_FragColor=vec4(ramp(.55+.45*(1.-vLife))*a*2.2,a);}`);

  return {
    opaque: [rock], post: { shock: { x: .5, y: .5, r: 0, w: 0, s: 0 }, haze: { x: .5, y: .5, r: 0, s: 0 } },
    glow: groundMat,
    update(t) {
      const age = t - T.impact; u.uAge.value = age; rune.uniforms.uT.value = t;
      const inFlight = t >= 0.55 && t < T.impact, k = clamp01((t - .55) / (T.impact - .55)), kk = Math.pow(k, 1.5);
      rock.visible = inFlight; wake.visible = inFlight; u.uHeat.value = clamp01(kk * 1.1);
      rock.position.lerpVectors(start, land, kk).add(new THREE.Vector3(0, 2.1, 0)); rock.rotation.set(t * 1.7, t * 1.1, 0);
      wake.position.copy(rock.position); wake.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().negate()); wake.scale.set(1, 1, 1);
      pillar.visible = age >= 0; flash.visible = age >= 0 && age < .5;
      const gr = ease.outExpo(clamp01(age / .5)); pillar.scale.set(1, 1, 1); pillarMat.uniforms.uR.value = 3.2 * gr + .6; pillarMat.uniforms.uH.value = 14 * ease.outCubic(clamp01(age / .35));
      flashMat.uniforms.uR.value = 1 + 6 * ease.outExpo(clamp01(age / .4)); flash.position.set(0, 1.5, 0);
      groundMat.uniforms.uGlow.value = (inFlight ? .8 * kk : 0) + (age >= 0 ? 5 * Math.exp(-age * 1.1) : 0);
      this.post.shock.r = age > 0 ? age * 30 * (1 - .25 * age) : -1; this.post.shock.w = 3; this.post.shock.s = age > 0 ? .06 * Math.exp(-age * 1.6) : 0;
      this.post.haze.s = age > 0 ? .012 * Math.exp(-age * .55) : 0; this.post.haze.r = 7;
      // screen-space centres
      const c = new THREE.Vector3(0, 1.2, 0).project(camera); this.post.shock.x = c.x * .5 + .5; this.post.shock.y = c.y * .5 + .5; this.post.haze.x = this.post.shock.x; this.post.haze.y = this.post.shock.y;
    },
  };
}

// =============================== FROST SHARD ===============================
function buildFrost() {
  const a = new THREE.Vector3(-5.2, 1.5, 0), b = new THREE.Vector3(5.8, 1.3, 0);
  const T = { cast: .2, hit: .85 };
  const u = { uAge: { value: 0 } };
  const shardGeo = (() => { const g = new THREE.OctahedronGeometry(1, 0).scale(.28, .28, 1.2).toNonIndexed(); g.computeVertexNormals(); return g; })();
  const shardMat = mat(shared, { uHot: { value: 1 } }, `varying vec3 vP;varying vec3 vL;void main(){vL=position;vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
`varying vec3 vP;varying vec3 vL;${GLSL_COMMON}${ICE}void main(){vec3 N=normalize(cross(dFdx(vP),dFdy(vP)));vec3 V=normalize(cameraPosition-vP);float f=pow(1.-abs(dot(N,V)),2.2);
 float facet=.4+.6*max(0.,dot(N,normalize(vec3(.3,.9,.5))));float spec=pow(max(0.,dot(reflect(-normalize(vec3(.3,.9,.5)),N),V)),24.);float inner=smoothstep(.0,1.2,1.-abs(vL.z)/1.2);
 float v=clamp(.25+facet*.35+f*.6+inner*.35+spec,0.,1.);gl_FragColor=vec4(ramp(v)*(.6+.8*inner)+ramp(1.)*spec*.8,1.);}`, { additive: false, depthWrite: true, transparent: false });
  const shard = new THREE.Mesh(shardGeo, shardMat); shard.scale.setScalar(1.7); opaque.add(shard);
  // vapour trail: cone shell flow
  const trailMat = mat(shared, { uAge: u.uAge }, `varying vec2 vUv;varying vec3 vP;varying vec3 vN;varying float vZ;void main(){vUv=uv;vec3 p=position;p.z*=5.;p.xy*=.9;vec4 w=modelMatrix*vec4(p,1.);vP=w.xyz;vN=normalize(mat3(modelMatrix)*normal);vec4 mv=viewMatrix*w;vZ=mv.z;gl_Position=projectionMatrix*mv;}`,
`varying vec2 vUv;varying vec3 vP;varying vec3 vN;varying float vZ;uniform float uAge;${GLSL_COMMON}${GLSL_DEPTH}${ICE}void main(){float along=1.-vUv.y;float n=fbm(vec3(vUv.x*9.,along*5.-uAge*6.,uAge));float v=clamp((1.-along)*(.5+n)-along*.45,0.,1.);
 float fres=pow(max(0.,dot(normalize(vN),normalize(cameraPosition-vP))),.9);float al=smoothstep(.05,.4,v)*fres*softDepth(vZ,1.);gl_FragColor=vec4(ramp(v)*al,al);}`, { side: THREE.DoubleSide });
  const trail = new THREE.Mesh(new THREE.ConeGeometry(.55, 1, 28, 1, true).translate(0, .5, 0).rotateX(Math.PI / 2), trailMat); vfx.add(trail);
  // frost motes spiralling in the wake (instanced)
  const motes = billboards(70, { uAge: u.uAge, uA: { value: a }, uB: { value: b }, uCast: { value: T.cast }, uHit: { value: T.hit } },
`uniform float uAge;uniform vec3 uA;uniform vec3 uB;uniform float uCast;uniform float uHit;void main(){vS=aSeed;vUv=uv;float lag=aSeed.x*.35;float t=uAge-lag;float s=clamp((t-uCast)/(uHit-uCast),0.,1.);
 vec3 p=mix(uA,uB,s);float ang=aSeed.y*6.2831+t*9.;float rad=.18+.5*aSeed.z*(1.+ lag*3.);p+=vec3(0.,sin(ang),cos(ang))*rad;p.y-=lag*.8;vLife=clamp(lag/.35+.15*step(uHit,uAge)*(uAge-uHit)*3.,0.,1.);
 vec4 mv=viewMatrix*vec4(p,1.);mv.xy+=position.xy*.13*(1.-vLife)*step(uCast,t)*step(uAge,uHit+.25);vZ=mv.z;gl_Position=projectionMatrix*mv;}`,
`${ICE}void main(){float d=length(vUv-.5)*2.;float core=smoothstep(1.,0.,d);float a=core*core*(1.-vLife);gl_FragColor=vec4(ramp(.5+.5*(1.-vLife))*a*1.8,a);}`);
  // impact: shattered shards (instanced), mist puffs (baked smoke flipbook through the ramp), frost ring SDF, flash
  const shards = debrisMesh(36, shardGeo, { uAge: { value: -1 }, uOrigin: { value: b.clone() }, uSpeed: { value: 8 }, uSize: { value: .55 } },
`void main(){vec3 N=normalize(vN);float f=.4+.6*max(0.,dot(N,normalize(vec3(.3,.9,.5))));float hot=1.-smoothstep(0.,.7,vLife*1.4);gl_FragColor=vec4(ramp(clamp(f*.7+hot*.5,0.,1.))*(.8+hot),1.);}`.replace("void main", `${ICE}void main`));
  const mist = billboards(16, { uAge: u.uAge, uFlip: { value: flip }, uHit: { value: T.hit }, uO: { value: b.clone() } },
`uniform float uAge;uniform float uHit;uniform vec3 uO;void main(){vS=aSeed;vUv=uv;float t=max(uAge-uHit,0.);vec3 r=hash13(aSeed.x*33.);vLife=clamp(t/(1.1+aSeed.z),0.,1.);
 vec3 p=uO+vec3((r.x-.5)*2.4*(.3+vLife),.3+t*(.9+r.y*.8),(r.z-.5)*2.4*(.3+vLife));vec4 mv=viewMatrix*vec4(p,1.);mv.xy+=position.xy*(1.2+vLife*2.4)*step(uHit,uAge);vZ=mv.z;gl_Position=projectionMatrix*mv;}`,
`uniform sampler2D uFlip;${ICE}void main(){float f=clamp(vLife,0.,.999)*8.;float i0=floor(f);vec2 cell=vec2(1./8.);vec2 uvA=(vec2(i0,7.-0.)+vUv)*cell;vec4 ta=texture2D(uFlip,uvA);float cov=ta.r;
 float a=cov*(1.-vLife)*.7*softDepth(vZ,1.2);gl_FragColor=vec4(ramp(.25+.4*cov)*a,a);}`, true);
  const quad = (size, y) => new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2).translate(b.x, y, b.z);
  const frostRing = new THREE.Mesh(quad(14, .05), mat(shared, { uAge: u.uAge, uHit: { value: T.hit } }, `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}`,
`varying vec2 vUv;uniform float uAge;uniform float uHit;${GLSL_COMMON}${ICE}void main(){float t=uAge-uHit;vec2 p=(vUv-.5)*14.;float r=length(p);float an=atan(p.y,p.x);float R=ease(t);
 float spikes=pow(abs(sin(an*7.)),3.)*.9+.25;float edge=R*(3.4+spikes*2.2);float fill=smoothstep(edge,edge-.5,r);float rim=smoothstep(.4,0.,abs(r-edge));
 vec2 vv=voronoiEdge(p*1.6);float crystal=1.-smoothstep(0.,.12,vv.y);float v=clamp(fill*(.3+.5*fbm(vec3(p*.9,1.)))+rim*.9+crystal*fill*.9,0.,1.);
 float a=v*step(0.,t)*(1.-smoothstep(1.2,2.2,t));gl_FragColor=vec4(ramp(v)*a,a);}`.replace("void main", "float ease(float t){return 1.-exp(-6.*max(t,0.));}void main"), { side: THREE.DoubleSide }));
  vfx.add(frostRing);
  const flash = billboards(1, { uAge: u.uAge, uHit: { value: T.hit }, uO: { value: b.clone() } },
`uniform float uAge;uniform float uHit;uniform vec3 uO;void main(){vUv=uv;vec4 mv=viewMatrix*vec4(uO,1.);float t=uAge-uHit;mv.xy+=position.xy*(1.5+7.*(1.-exp(-9.*max(t,0.))))*step(0.,t);vZ=mv.z;vLife=clamp(t/.3,0.,1.);gl_Position=projectionMatrix*mv;}`,
`${ICE}void main(){float d=length(vUv-.5)*2.;float a=pow(smoothstep(1.,0.,d),2.5)*(1.-vLife);gl_FragColor=vec4(ramp(.7)*a*.7,a);}`);
  return {
    post: { shock: { x: .5, y: .5, r: 0, w: 0, s: 0 }, haze: { x: .5, y: .5, r: 0, s: 0 } }, glow: groundMat,
    update(t) {
      u.uAge.value = t; shards.uniforms.uAge.value = t - T.hit;
      const fly = t >= T.cast && t < T.hit, s = clamp01((t - T.cast) / (T.hit - T.cast));
      shard.visible = fly; trail.visible = fly;
      shard.position.lerpVectors(a, b, s); shard.position.y += Math.sin(s * Math.PI) * .5; shard.rotation.z = t * 6;
      const dir = new THREE.Vector3().subVectors(b, a).normalize(); shard.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir); shard.rotateZ(t * 6);
      trail.position.copy(shard.position); trail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().negate());
      const age = t - T.hit; groundMat.uniforms.uGlowCol.value.set(.2, .55, 1);
      groundMat.uniforms.uGlowPos.value.copy(fly ? shard.position : b); groundMat.uniforms.uGlow.value = fly ? 1.2 : (age > 0 ? 3 * Math.exp(-age * 1.8) : 0);
      const c = b.clone().setY(1).project(camera); this.post.shock.x = c.x * .5 + .5; this.post.shock.y = c.y * .5 + .5;
      this.post.shock.r = age > 0 ? age * 14 : -1; this.post.shock.w = 1.6; this.post.shock.s = age > 0 ? .035 * Math.exp(-age * 3) : 0; this.post.haze.s = 0;
    },
  };
}

// ============================== POST: bloom + distortion ==============================
const postMat = new THREE.ShaderMaterial({
  uniforms: { tScene: { value: rtScene.texture }, uRes: { value: new THREE.Vector2(W, H) }, uShock: { value: new THREE.Vector4() }, uHaze: { value: new THREE.Vector4() }, uAspect: { value: W / H } },
  vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader: `varying vec2 vUv;uniform sampler2D tScene;uniform vec2 uRes;uniform vec4 uShock;uniform vec4 uHaze;uniform float uAspect;${GLSL_COMMON}
void main(){vec2 uv=vUv;vec2 d=uv-uShock.xy;d.x*=uAspect;float r=length(d);float Rs=uShock.z*.032;// world radius -> rough screen units
 float ring=exp(-pow((r-Rs)/max(uShock.w*.012,.001),2.));uv+=normalize(d+1e-5)*vec2(1./uAspect,1.)*ring*uShock.z*0.+normalize(d+1e-5)*vec2(1./uAspect,1.)*ring*uHaze.w*0.;
 uv+=normalize(d+1e-5)*vec2(1./uAspect,1.)*ring*(uShock.w>0.?1.:0.)*uShockAmt();
 vec2 hd=vUv-uHaze.xy;hd.x*=uAspect;float hm=smoothstep(.45,.0,length(hd))*step(.0001,uHaze.w);vec2 n=vec2(vnoise(vec3(vUv*9.,uHaze.z)),vnoise(vec3(vUv*9.+4.,uHaze.z)))-.5;uv+=n*hm*uHaze.w*3.;
 vec3 c=texture2D(tScene,uv).rgb;
 vec3 b=vec3(0.);for(int i=0;i<12;i++){float a=float(i)*.5236;vec2 o=vec2(cos(a),sin(a));b+=max(texture2D(tScene,uv+o*5./uRes).rgb-1.,0.)+max(texture2D(tScene,uv+o*14./uRes).rgb-1.,0.)*.8+max(texture2D(tScene,uv+o*32./uRes).rgb-1.,0.)*.6;}
 c*=1.-uDim;c+=b/12.*.9;c=1.-exp(-c*.8);c=pow(c,vec3(1./2.2));gl_FragColor=vec4(c,1.);}`.replace("uShockAmt()", "uShock.y*0.+uAmt").replace("uniform float uAspect;", "uniform float uAspect;uniform float uAmt;uniform float uDim;"),
});
postMat.uniforms.uAmt = { value: 0 };postMat.uniforms.uDim = { value: 0 };
const fsq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMat); const postScene = new THREE.Scene(); postScene.add(fsq);
const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

// ============================== run ==============================
const fxObj = FX === "meteor" ? buildMeteor() : buildFrost();
if (FX === "meteor") { camera.position.set(0, 11, 20); camera.lookAt(0, 6.5, 0); }
else { camera.position.set(1.2, 4.2, 11.5); camera.lookAt(1.2, 1.3, 0); }
const bg = new THREE.Color(0.32, .42, .6);

function render(t) {
  fxObj.update(t);
  const ps = fxObj.post;
  postMat.uniforms.uShock.value.set(ps.shock.x, ps.shock.y, Math.max(ps.shock.r, 0), ps.shock.w);
  postMat.uniforms.uAmt.value = ps.shock.s;postMat.uniforms.uDim.value = FX === "meteor" ? .35 * clamp01((t - .15) / .4) * (1 - clamp01((t - 1.7) / 1.0)) : 0;
  postMat.uniforms.uHaze.value.set(ps.haze.x, ps.haze.y, t * 2, ps.haze.s);
  renderer.setClearColor(bg, 1);
  vfx.visible = false; renderer.setRenderTarget(rtDepth); renderer.clear(); renderer.render(scene, camera);
  vfx.visible = true; renderer.setRenderTarget(rtScene); renderer.clear(); renderer.render(scene, camera);
  renderer.setRenderTarget(null); renderer.render(postScene, postCam);
}
window.__render = render;
window.__stats = () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, programs: renderer.info.programs?.length });
window.__dispose = () => { disposeTree(scene); rtDepth.dispose(); rtScene.dispose(); renderer.dispose(); };
// Pre-compile every program before the first visible frame.
renderer.compile(scene, camera); render(0);
window.__ready = true;
if (params.get("play")) { const t0 = performance.now(); const loop = () => { render(((performance.now() - t0) / 1000) % (FX === "meteor" ? 3.4 : 2.6)); requestAnimationFrame(loop); }; loop(); }
