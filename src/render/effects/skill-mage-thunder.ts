/**
 * `render/effects/skill-mage-thunder` — Thunderfall (雷電術, `23` §6.1). L4, three.js.
 *
 * Four layers: a tall jagged bolt dropping from the sky, electric sparks, a ground flash with a
 * voltage scar (one layer), and a brief dark smoke puff after the strike. Each foe the strike hits asks for one
 * bolt, but hits of one cast that land together on one spot share it. At the maximum level the strike
 * is a storm circle (the ability record's own radius): a thick bolt with two side forks, a wide
 * flash ring, a heavier smoke cloud and the shared shockwave, and every hit inside the circle shares
 * that one bolt instead of drawing one each.
 */

import { ABILITY_DEFS } from "@/content/abilities";
import { Vector2, Vector4 } from "three";
import {
  MOTE_FRAGMENT,
  moteUniforms,
  type SkillBuilder,
  type SkillEnv,
  type SkillFx,
  type SkillHit,
} from "./skill-kit";
import { ARC_FRAGMENT, arcVertex, ribbonBundle } from "./skill-mage-misc";

const record = ABILITY_DEFS.find((d) => d.id === "thunderfall")!;
/** The strike radius at each form, read from the record: the base and the maximum-level circle. */
const BASE_RADIUS_M = record.radiusM;
const MAX_RADIUS_M = record.upgradeTrack.reduce((r, e) => r + (e.radiusAdd ?? 0), record.radiusM);

const BOLT_LIFE_S = 0.4;
const SKY_M = 20;
/** Hits of one cast this close in time and space share one bolt. */
const SHARE_S = 0.25;

/**
 * The ground under a strike: a bright flash that dies fast, a ring front (heavier on the maximum-level
 * storm circle) and branching voltage scars with a dark scorch disc that outlast it.
 */
const GROUND_FRAGMENT = /* glsl */ `
void main(){vec2 p=(vUv-.5)*2.;float r=length(p);float n=fbm(vec3(p*3.,vS.x*5.));
 float flash=smoothstep(1.,0.,r+.25*n)*(1.-smoothstep(0.,.18,vT));
 float ring=smoothstep(.16,0.,abs(r-(.35+.6*clamp(vT*4.,0.,1.))))*(1.-smoothstep(.12,.5,vT));
 float edge=vA.y>.5?1.:0.;
 vec2 vv=voronoiEdge(p*3.2+vS.x*9.);
 float crack=1.-smoothstep(0.,.12,vv.y);float mask=smoothstep(1.,.15,r+.4*n);
 float life=1.-smoothstep(.4,1.,vT);float glow=crack*mask*(1.-smoothstep(0.,.35,vT));
 float disc=smoothstep(.9,.2,r+.2*n)*life;
 vec3 c=ramp3(1.)*flash*1.6+ramp3(.7)*ring*(.8+.8*edge)+ramp3(.6+.4*crack)*(glow*1.4+crack*mask*.25*life);
 gl_FragColor=vec4(c+uRim*disc*.5,disc*.5);}`;

/** The brief black smoke after the strike: dark, soft puffs that rise and thin out. */
const SMOKE_FRAGMENT = /* glsl */ `
void main(){vec2 p=(vUv-.5)*2.;float r=length(p);float n=fbm(vec3(p*2.4,vS.x*7.+vAge*.9));
 float a=smoothstep(1.,.15,r+.4*n)*(1.-smoothstep(.2,1.,vT))*.8*softDepth(vZ,.5);
 vec3 c=vec3(.045,.04,.06)*(1.-.4*vT)+uRim*.05;
 gl_FragColor=vec4(c*a,a);}`;

function thunderfall(env: SkillEnv): SkillFx {
  const low = env.lowTier;
  const bolt = env.layer({
    kind: "custom",
    vertex: arcVertex(BOLT_LIFE_S, 0.075, 0.04, 0.8),
    geometry: ribbonBundle(),
    capacity: 24,
    fragment: ARC_FRAGMENT,
    order: 8,
  });
  const sparks = env.layer({
    kind: "motes",
    capacity: low ? 60 : 160,
    uniforms: moteUniforms([6, 9, 1.5, 0.45], [0.12, 0.02, 0, 0.3], [0.7, 2.6, 0, 1]),
    fragment: MOTE_FRAGMENT,
    order: 8,
  });
  const ground = env.layer({
    kind: "ground",
    capacity: 12,
    uniforms: { uExt: { value: new Vector2(1, 1.6) } },
    fragment: GROUND_FRAGMENT,
    order: 1,
  });
  const smoke = env.layer({
    kind: "billboard",
    capacity: low ? 12 : 30,
    uniforms: { uP: { value: new Vector4(1.1, 0.7, 1.8, 0.9) } },
    fragment: SMOKE_FRAGMENT,
    options: { premultiplied: true },
    order: 6,
  });
  let n = 0;
  let lastT = -10;
  let lastX = 0;
  let lastZ = 0;
  return {
    layers: [bolt, sparks, ground, smoke],
    impact(h: SkillHit, nowS: number): void {
      n += 1;
      const maxed = h.maxed;
      const radius = maxed ? MAX_RADIUS_M : BASE_RADIUS_M;
      // Hits of one strike share one bolt: the storm circle shares it across its whole radius.
      const dx = h.x - lastX;
      const dz = h.z - lastZ;
      const shared = nowS - lastT < SHARE_S && dx * dx + dz * dz < radius * radius;
      // A little spark at each foe struck, shared bolt or not.
      sparks.burst(low ? 3 : 6, h.x, h.y + 1, h.z, nowS, 0, 0, 1, 0, 0.45);
      if (shared) return;
      lastT = nowS;
      lastX = h.x;
      lastZ = h.z;
      const roll = n * 2.399963;
      const sx = h.x + Math.cos(roll) * 2.2;
      const sz = h.z + Math.sin(roll) * 2.2;
      bolt.burst(1, sx, h.y + SKY_M, sz, nowS, h.x, h.y, h.z, 0, BOLT_LIFE_S);
      if (maxed) {
        // The storm circle: two more bolts either side, a wide ring and a shockwave.
        for (let k = 1; k <= 2; k += 1) {
          const a = roll + k * 2.1;
          const bx = h.x + Math.cos(a) * radius * 0.55;
          const bz = h.z + Math.sin(a) * radius * 0.55;
          bolt.burst(1, bx + 1.5, h.y + SKY_M, bz, nowS, bx, h.y, bz, 0, BOLT_LIFE_S);
          sparks.burst(low ? 4 : 10, bx, h.y + 0.5, bz, nowS, 0, 0, 1, 0, 0.5);
        }
        env.shock(h.x, h.y + 0.3, h.z, nowS, radius, 16, 0.5);
      }
      sparks.burst(low ? 8 : 18, h.x, h.y + 0.5, h.z, nowS, 0, 0, maxed ? 1.6 : 1, 0, 0.55);
      ground.burst(1, h.x, h.y, h.z, nowS, 0, maxed ? 1 : 0, radius * 1.1, n * 1.7, 1.6);
      const puffs = maxed ? 5 : 2;
      for (let k = 0; k < puffs; k += 1) {
        const a = roll + k * 1.7;
        smoke.burst(
          1,
          h.x + Math.cos(a) * radius * 0.35,
          h.y + 0.2,
          h.z + Math.sin(a) * radius * 0.35,
          nowS,
          maxed ? 2.2 : 1.3,
          n + k,
          0,
          0,
          1.1,
        );
      }
    },
  };
}

export const thunderfallBuilder: SkillBuilder = { skillId: "thunderfall", build: thunderfall };
