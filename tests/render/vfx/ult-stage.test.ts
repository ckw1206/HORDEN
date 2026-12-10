// R-25.14, R-5.13: the staged ultimates keep their draw-call, light and shockwave budget, are pooled
// (a cast allocates nothing and dispose frees everything), their registry matches the sets,
// and their shaders write finite values (R-29.13).
import { describe, expect, it } from "vitest";
import { pyreCataclysm, quickeningGale, sunderingArc, verdantMaw } from "@/content/abilities";
import {
  BufferGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedBufferGeometry,
  Mesh,
  PointLight,
  Texture,
} from "three";
import {
  ULT_BUILDERS,
  ULT_DEFS,
  ultImpactAtS,
  VFX_DISTORT_SCALE,
  VFX_LOW_PARTICLE_FRAC,
  VFX_SETS,
  VFX_ULT_CAST_MAX_S,
  VFX_ULT_DRAW_CALLS_MAX,
  VFX_ULT_LIGHTS_MAX,
  VFX_ULT_SHOCKWAVES_MAX,
  VFX_ULT_STAGE_LINGER_MAX_S,
  VFX_ULT_TRAVEL_MAX_S,
  createEffectPool,
  createUltStage,
  playCast,
  playImpact,
  playLinger,
  ultIndex,
  type UltAssets,
  type UltTimeline,
} from "@/render/effects";
import * as GLSL from "@/render/effects/ult-meteor-glsl";
import { ARC_HALF_RAD, ARC_REACH_M } from "@/render/effects/ult-arc-glsl";
import { GLSL_NOISE, GLSL_RAMP3, GLSL_SOFT_DEPTH } from "@/render/effects/ult-glsl";

function assets(): UltAssets {
  const rock = new IcosahedronGeometry(2, 1);
  rock.setAttribute(
    "color",
    new Float32BufferAttribute(new Float32Array(rock.getAttribute("position").count * 4), 4),
  );
  const model = (): BufferGeometry => {
    const g = new IcosahedronGeometry(0.4, 0);
    g.setAttribute(
      "color",
      new Float32BufferAttribute(new Float32Array(g.getAttribute("position").count * 4), 4),
    );
    return g;
  };
  const models: Record<string, BufferGeometry> = {};
  for (const stem of [
    "tornado_funnel",
    "tornado_leaf",
    "sundering_crescent",
    "rock_slab",
    "maw_jaw_upper",
    "maw_jaw_lower",
    "maw_thorn",
  ]) {
    models[stem] = model();
  }
  return { rock, chunk: new IcosahedronGeometry(0.3, 0), flipbook: new Texture(), models };
}

const withinBounds = (t: UltTimeline): boolean =>
  t.castS <= VFX_ULT_CAST_MAX_S &&
  t.travelS <= VFX_ULT_TRAVEL_MAX_S &&
  t.lingerS <= VFX_ULT_STAGE_LINGER_MAX_S &&
  t.activeS > 0 &&
  t.activeS < t.lingerS;

function count(root: { traverse(f: (o: unknown) => void): void }): number {
  let n = 0;
  root.traverse(() => (n += 1));
  return n;
}

function runToEnd(stage: ReturnType<typeof createUltStage>): number {
  let peak = 0;
  for (let i = 0; i < 2000 && stage.active; i += 1) {
    stage.update(1 / 60, false);
    expect(stage.drawCalls).toBeLessThanOrEqual(VFX_ULT_DRAW_CALLS_MAX);
    peak = Math.max(peak, stage.drawCalls);
  }
  return peak;
}

describe("staged ultimates — R-25.14", () => {
  it("R-25.14, R-25.15: the budget constants match the rulebook", () => {
    expect([
      VFX_ULT_DRAW_CALLS_MAX,
      VFX_ULT_LIGHTS_MAX,
      VFX_ULT_SHOCKWAVES_MAX,
      VFX_LOW_PARTICLE_FRAC,
      VFX_DISTORT_SCALE,
    ]).toEqual([12, 1, 1, 0.35, 0.5]);
  });

  it("R-25.14: staged sets and ultimate records match one to one, within R-25.11's bounds", () => {
    const staged = VFX_SETS.filter((s) => s.staged === true).map((s) => s.skillId);
    expect(staged.length).toBeGreaterThan(0);
    // A skill with no primitive set (the summon) has a record and no staged set.
    const withSets = ULT_DEFS.filter((d) => VFX_SETS.some((s) => s.skillId === d.skillId));
    expect([...staged].sort()).toEqual(withSets.map((d) => d.skillId).sort());
    for (const def of ULT_DEFS) {
      expect(ULT_BUILDERS.filter((b) => b.skillId === def.skillId)).toHaveLength(1);
      expect(withinBounds(def.timeline)).toBe(true);
      expect(def.drawCalls).toBeLessThanOrEqual(VFX_ULT_DRAW_CALLS_MAX);
    }
    expect(ultIndex("swiftshot")).toBe(-1);
    expect(withinBounds({ ...ULT_DEFS[0]!.timeline, castS: VFX_ULT_CAST_MAX_S + 0.1 })).toBe(false);
    expect(withinBounds({ ...ULT_DEFS[0]!.timeline, activeS: 9 })).toBe(false);
  });

  it("R-5.19: each staged ultimate's impact frame is its ability's damage tick, and its drawn reach is the hitbox", () => {
    const content = {
      pyre_cataclysm: pyreCataclysm,
      sundering_arc: sunderingArc,
      verdant_maw: verdantMaw,
    };
    for (const [id, ability] of Object.entries(content)) {
      const def = ULT_DEFS.find((d) => d.skillId === id)!;
      // The first wave lands impactDelayS after the cast; the effect reaches its impact then.
      expect(ultImpactAtS(def), id).toBeCloseTo(ability.impactDelayS!, 6);
      expect(def.radiusM, id).toBe(ability.radiusM);
    }
    // The cone the crescents and fissures are drawn in is the ability's cone.
    expect(ARC_REACH_M).toBe(sunderingArc.radiusM);
    expect(ARC_HALF_RAD).toBeCloseTo((sunderingArc.angleDeg / 2) * (Math.PI / 180), 3);
    // A buff has no damage, so no hit feel and no impact beat.
    expect(quickeningGale.baseDamage).toBe(0);
    expect(ULT_DEFS.find((d) => d.skillId === "quickening_gale")!.impactWeight).toBe(0);
    for (const def of ULT_DEFS) {
      expect(def.impactWeight).toBeGreaterThanOrEqual(0);
      expect(def.impactWeight).toBeLessThanOrEqual(1);
    }
  });

  it("R-25.14: the stage reports one impact per cast, and none for an ultimate with no hit feel", () => {
    const stage = createUltStage(0.1, 400, false);
    stage.build(assets());
    for (const def of ULT_DEFS) {
      stage.cast(def.skillId, 0, 0, 0, 0, 0, 10);
      let landed = 0;
      for (let i = 0; i < 2000 && stage.active; i += 1)
        if (stage.update(1 / 60, false)) landed += 1;
      expect(landed, def.skillId).toBe(def.impactWeight > 0 ? 1 : 0);
    }
  });

  it("R-5.13: the staged ultimate's damage radius matches its content record", () => {
    expect(ULT_DEFS[0]!.radiusM).toBe(pyreCataclysm.radiusM);
    const arc = ULT_DEFS.find((d) => d.skillId === "sundering_arc")!;
    expect(arc.radiusM).toBe(sunderingArc.radiusM);
  });

  it("R-25.14: a cast plays within the draw-call budget with one parked light, and ends clean", () => {
    const stage = createUltStage(0.1, 400, false);
    stage.build(assets());
    const lights: PointLight[] = [];
    stage.root.traverse((o) => {
      if ((o as PointLight).isPointLight === true) lights.push(o as PointLight);
    });
    expect(lights).toHaveLength(VFX_ULT_LIGHTS_MAX);
    expect(lights[0]!.intensity).toBe(0);
    expect(stage.cast("swiftshot", 0, 0, 0, 0, 0, 10)).toBe(false);
    expect(stage.cast("pyre_cataclysm", 0, 0, 0, 0, 0, 10)).toBe(true);
    expect(runToEnd(stage)).toBeGreaterThanOrEqual(5);
    expect(stage.active).toBe(false);
    expect(stage.drawCalls).toBe(0);
    expect(stage.post).toBeNull();
    expect(lights[0]!.intensity).toBe(0);
    // Every record stays within its own declared draw calls and the stage budget, and ends clean.
    for (const def of ULT_DEFS) {
      expect(stage.cast(def.skillId, 0, 0, 0, 0.7, 0, 10)).toBe(true);
      const peak = runToEnd(stage);
      expect(peak).toBeLessThanOrEqual(def.drawCalls);
      // R-25.14: the maw draws its two jaw halves as one merged mesh, so the staged summon peaks at 7 calls.
      if (def.skillId === "verdant_maw") expect(peak).toBe(7);
      expect(stage.active).toBe(false);
      expect(lights[0]!.intensity).toBe(0);
    }
  });

  it("R-25.14: after the active phase only the ground cracks and embers draw, and the light is released", () => {
    const stage = createUltStage(0.1, 400, false);
    stage.build(assets());
    stage.cast("pyre_cataclysm", 0, 0, 0, 0, 0, 10);
    const def = ULT_DEFS[0]!;
    const light = stage.root.children.find(
      (o) => (o as PointLight).isPointLight === true,
    ) as PointLight;
    let landed = 0;
    let sawLight = false;
    for (let i = 0; i < 2000 && stage.active; i += 1) {
      if (stage.update(1 / 60, false)) landed += 1;
      const age = (i + 1) / 60 - (def.timeline.castS + def.timeline.travelS);
      if (light.intensity > 0) sawLight = true;
      if (stage.active && age > def.timeline.activeS + 0.05) {
        expect(stage.drawCalls).toBe(2);
        expect(light.intensity).toBe(0);
        expect(stage.post!.shockAmt).toBe(0);
      }
    }
    expect(landed).toBe(1);
    expect(sawLight).toBe(true);
  });

  it("R-25.14: casts allocate nothing, and dispose frees the loaded assets", () => {
    const loaded = assets();
    const stage = createUltStage(0.1, 400, false);
    stage.build(loaded);
    const before = count(stage.root);
    for (let i = 0; i < 20; i += 1) {
      stage.cast("pyre_cataclysm", i, 0, 0, 0, 0, 10);
      runToEnd(stage);
    }
    expect(count(stage.root)).toBe(before);
    let freed = false;
    loaded.rock.addEventListener("dispose", () => (freed = true));
    stage.dispose();
    expect(freed).toBe(true);
    expect(stage.root.parent).toBeNull();
  });

  it("R-25.14: the LOW tier keeps a fraction of the particles", () => {
    const peak = (low: boolean): number => {
      const stage = createUltStage(0.1, 400, low);
      stage.build(assets());
      let max = 0;
      stage.root.traverse((o) => {
        const g = (o as Mesh).geometry as BufferGeometry | undefined;
        if (g instanceof InstancedBufferGeometry) max = Math.max(max, g.instanceCount);
      });
      return max;
    };
    expect(peak(false)).toBe(420);
    expect(peak(true)).toBe(Math.round(420 * VFX_LOW_PARTICLE_FRAC));
  });

  it("R-25.14: a staged set plays no primitive cast, impact or linger", () => {
    const pool = createEffectPool();
    expect(playCast(pool, "pyre_cataclysm", 0, 0, 0, 3, 0, 0)).toBe(true);
    expect(pool.live).toBe(0);
    expect(playLinger(pool, "pyre_cataclysm", 0, 0, 0, 1)).toBe(false);
    expect(playImpact(pool, "pyre_cataclysm", 1, 0, 0, 0, 0)).toBe(false);
    expect(pool.live).toBe(0);
  });
});

/** The first argument of every `pow(` call in `src`. */
function powBases(src: string): string[] {
  const out: string[] = [];
  for (let at = src.indexOf("pow("); at >= 0; at = src.indexOf("pow(", at + 4)) {
    let depth = 0;
    let i = at + 4;
    for (; i < src.length; i += 1) {
      const ch = src[i];
      if (ch === "(") depth += 1;
      else if (ch === ")") depth -= 1;
      else if (ch === "," && depth === 0) break;
    }
    out.push(src.slice(at + 4, i).trim());
  }
  return out;
}

const clamped = (base: string): boolean => /^(max|clamp)\(/.test(base);

describe("staged ultimate shaders write finite values — R-29.13", () => {
  const sources = [
    ...Object.values(GLSL).flatMap((l) => [l.vertex, l.fragment]),
    GLSL_NOISE,
    GLSL_RAMP3,
    GLSL_SOFT_DEPTH,
  ];

  it("R-29.13: every pow() base is clamped at 0, and no face normal or unguarded angle is taken", () => {
    let seen = 0;
    for (const src of sources) {
      for (const base of powBases(src)) {
        seen += 1;
        expect(clamped(base), `pow(${base})`).toBe(true);
      }
      expect(src).not.toMatch(/normalize\(cross\(/);
      for (const line of src.split("\n").filter((l) => l.includes("atan("))) {
        expect(line).toMatch(/length\(\w+\)>1e-4\?atan\(/);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("R-29.13: the check rejects an unclamped base", () => {
    expect(powBases("pow(x,2.)").map(clamped)).toEqual([false]);
  });
});
