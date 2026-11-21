// R-25.1, R-25.2, R-25.3: every skill has one distinct effect set, and each check fails when
// the registry is wrong (a missing set, a duplicated shape, an over-long cast).
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS } from "@/content/abilities";
import { CHARACTER_DEFS } from "@/content/creatures";
import { DASH_STYLE_KEYS } from "@/content/keys";
import {
  VFX_CAST_MAX_S,
  VFX_COLOUR_TOKENS,
  VFX_IMPACT_MAX_S,
  VFX_LINGER_MAX_S,
  VFX_LAYERS_MAX,
  VFX_PRIM_INSTANCES_PER_EFFECT_MAX,
  VFX_SETS,
  VFX_SHAPES,
  VFX_ULT_CAST_MAX_S,
  VFX_ULT_IMPACT_MAX_S,
  VFX_ULT_LINGER_MAX_S,
  VFX_ULT_PARTS_MAX,
  vfxSetIndex,
  type Layer,
  type ShapeDef,
  type VfxSetDef,
} from "@/render/effects";

/** The legacy ultimate no class or creature uses; the only ability that needs no set. */
const NO_SET = new Set(["verdant_maw"]);
const DASH_ELEMENT: Record<string, string> = { dash: "Wind", blink: "Arcane", leap: "Physical" };
const TOKENS_OF: Record<string, string[]> = {
  Physical: ["physical", "wind", "arcane"],
  Fire: ["fire"],
  Water: ["water"],
  Lightning: ["lightning"],
  Earth: ["earth", "poison"],
  Shadow: ["shadow"],
  Wind: ["wind"],
  Arcane: ["arcane"],
};

function skillIds(): string[] {
  return [
    ...ABILITY_DEFS.map((d) => d.id as string).filter((id) => !NO_SET.has(id)),
    ...DASH_STYLE_KEYS,
  ];
}
function elementOf(skillId: string): string {
  return DASH_ELEMENT[skillId] ?? ABILITY_DEFS.find((d) => d.id === skillId)!.element;
}
function phases(d: VfxSetDef): number {
  return [d.castS, d.travelS, d.impactS, d.linger].filter((p) => p !== undefined).length;
}

// Each check returns the offending ids, so a test can assert both directions.
const missing = (sets: readonly VfxSetDef[]): string[] =>
  skillIds().filter((id) => sets.filter((s) => s.skillId === id).length !== 1);
const dupShapes = (sets: readonly VfxSetDef[]): string[] =>
  sets.filter((s, i) => sets.findIndex((o) => o.shape === s.shape) !== i).map((s) => s.id);
const isUltimate = (s: VfxSetDef): boolean =>
  ABILITY_DEFS.find((d) => d.id === s.skillId)?.isUltimate === true;
/** R-25.3, R-25.11: an ultimate's set has the longer bounds, every other set the R-25.7 ones. */
const overlong = (sets: readonly VfxSetDef[]): string[] =>
  sets
    .filter((s) => {
      const ult = isUltimate(s);
      const cast = ult ? VFX_ULT_CAST_MAX_S : VFX_CAST_MAX_S;
      const impact = ult ? VFX_ULT_IMPACT_MAX_S : VFX_IMPACT_MAX_S;
      const linger = ult ? VFX_ULT_LINGER_MAX_S : VFX_LINGER_MAX_S;
      return (
        (s.castS ?? 0) > cast ||
        (s.impactS ?? 0) > impact ||
        (s.linger?.lifetimeFrom === "authored" && s.linger.lifetimeS > linger)
      );
    })
    .map((s) => s.id);
/** R-25.11: how many caps an ultimate's phases break: parts per layer, layers, parts per primitive. */
const overfull = (phases: readonly (readonly Layer[] | undefined)[]): number => {
  let bad = 0;
  for (const layers of phases) {
    if (layers === undefined) continue;
    if (layers.length > VFX_LAYERS_MAX) bad += 1;
    const perPrim = new Map<string, number>();
    for (const l of layers) {
      if (l.parts > VFX_ULT_PARTS_MAX) bad += 1;
      perPrim.set(l.prim, (perPrim.get(l.prim) ?? 0) + l.parts);
    }
    for (const n of perPrim.values()) if (n > VFX_PRIM_INSTANCES_PER_EFFECT_MAX) bad += 1;
  }
  return bad;
};
/** R-25.12: the shapes whose reach layers and `refM` disagree. */
const reachMismatch = (shapes: Readonly<Record<string, ShapeDef>>): string[] =>
  Object.entries(shapes)
    .filter(([, d]) => {
      const all = [d.body, d.cast ?? [], d.hit ?? [], d.linger ?? []].flat();
      return all.some((l) => l.reach) !== (d.refM !== undefined && d.refM > 0);
    })
    .map(([k]) => k);

describe("R-25.1 one set per skill", () => {
  it("R-25.1: every ability (bar the unused legacy ultimates) and dash style has exactly one set", () => {
    expect(missing(VFX_SETS)).toEqual([]);
    expect(NO_SET.size).toBe(1);
    for (const c of CHARACTER_DEFS) expect(NO_SET.has(c.ultimateId)).toBe(false);
  });

  it("fails when a skill is added without a set", () => {
    expect(missing(VFX_SETS.slice(1))).toEqual([VFX_SETS[0]!.skillId]);
    expect(missing([...VFX_SETS, VFX_SETS[0]!])).toEqual([VFX_SETS[0]!.skillId]);
  });

  it("set ids are `vfx_<skillId>`, unique, and every skill id looks up its own set", () => {
    for (const s of VFX_SETS) {
      expect(s.id).toBe(`vfx_${s.skillId}`);
      expect(VFX_SETS[vfxSetIndex(s.skillId)]).toBe(s);
    }
    expect(new Set(VFX_SETS.map((s) => s.id)).size).toBe(VFX_SETS.length);
    expect(vfxSetIndex("not_a_skill")).toBe(-1);
  });

  it("shape keys are registered, unique across sets and never share a layout row", () => {
    expect(dupShapes(VFX_SETS)).toEqual([]);
    for (const s of VFX_SETS) expect(VFX_SHAPES[s.shape]).toBeDefined();
    const rows = Object.values(VFX_SHAPES).map((r) => JSON.stringify(r));
    expect(new Set(rows).size).toBe(rows.length);
    // Both directions: a duplicated shape is caught.
    expect(dupShapes([...VFX_SETS, { ...VFX_SETS[0]!, id: "vfx_copy" }])).toEqual(["vfx_copy"]);
  });

  it("every set has at least two phases", () => {
    for (const s of VFX_SETS) expect(phases(s), s.id).toBeGreaterThanOrEqual(2);
    const bare: VfxSetDef = {
      id: "vfx_x",
      skillId: "x",
      shape: "needle",
      colour: "physical",
      impactS: 0.1,
    };
    expect(phases(bare)).toBe(1);
  });
});

describe("R-25.2 colour language", () => {
  it("R-25.2: each set's token matches its skill's element", () => {
    for (const s of VFX_SETS) {
      expect(VFX_COLOUR_TOKENS).toContain(s.colour);
      expect(TOKENS_OF[elementOf(s.skillId)], s.id).toContain(s.colour);
    }
    // Both directions: a fire skill drawn water-blue is wrong.
    expect(TOKENS_OF[elementOf("cinder_bolt")]).not.toContain("water");
  });
});

describe("R-25.3 phase timing", () => {
  it("R-25.3: every authored phase is within its bound", () => {
    expect(overlong(VFX_SETS)).toEqual([]);
    expect(overlong([{ ...VFX_SETS[0]!, castS: VFX_CAST_MAX_S + 0.01 }])).toHaveLength(1);
    expect(overlong([{ ...VFX_SETS[0]!, impactS: VFX_IMPACT_MAX_S + 0.01 }])).toHaveLength(1);
    expect(
      overlong([
        {
          ...VFX_SETS[0]!,
          linger: { lifetimeFrom: "authored", lifetimeS: VFX_LINGER_MAX_S + 0.01 },
        },
      ]),
    ).toHaveLength(1);
  });

  it("R-25.11: an ultimate's set keeps the longer bounds, and only an ultimate's set gets them", () => {
    const ults = VFX_SETS.filter(isUltimate);
    expect(ults.map((s) => s.skillId).sort()).toEqual([
      "pyre_cataclysm",
      "quickening_gale",
      "sundering_arc",
    ]);
    const pyre = ults.find((s) => s.skillId === "pyre_cataclysm")!;
    expect(overlong([{ ...pyre, castS: VFX_ULT_CAST_MAX_S }])).toEqual([]);
    expect(overlong([{ ...pyre, castS: VFX_ULT_CAST_MAX_S + 0.01 }])).toHaveLength(1);
    expect(overlong([{ ...pyre, impactS: VFX_ULT_IMPACT_MAX_S + 0.01 }])).toHaveLength(1);
    expect(
      overlong([
        { ...pyre, linger: { lifetimeFrom: "authored", lifetimeS: VFX_ULT_LINGER_MAX_S + 0.01 } },
      ]),
    ).toHaveLength(1);
    // A pool skill may not borrow an ultimate's bound.
    expect(overlong([{ ...VFX_SETS[0]!, castS: VFX_ULT_CAST_MAX_S }])).toHaveLength(1);
  });

  it("R-25.11: an ultimate's layers stay within its part cap and the shared layer and primitive caps", () => {
    for (const s of VFX_SETS.filter(isUltimate)) {
      const d = VFX_SHAPES[s.shape];
      expect(overfull([d.body, d.cast, d.hit, d.linger]), s.id).toBe(0);
    }
    const row = VFX_SHAPES.fire_pillar.body[0]!;
    expect(overfull([[{ ...row, parts: VFX_ULT_PARTS_MAX }]])).toBe(0);
    expect(overfull([[{ ...row, parts: VFX_ULT_PARTS_MAX + 1 }]])).toBeGreaterThan(0);
    expect(overfull([[row, row, row, row, row]])).toBeGreaterThan(0);
    expect(overfull([[row, { ...row, parts: 14 }]])).toBeGreaterThan(0);
  });

  it("R-25.12: a shape with a reach layer declares the reach it is authored at, and no other does", () => {
    expect(reachMismatch(VFX_SHAPES)).toEqual([]);
    for (const shape of ["giant_cone", "fire_pillar", "arrow_rain", "line_spikes"] as const)
      expect(VFX_SHAPES[shape].refM, shape).toBeGreaterThan(0);
    expect(reachMismatch({ x: { ...VFX_SHAPES.fire_pillar, refM: 0 } })).toEqual(["x"]);
    expect(reachMismatch({ x: { ...VFX_SHAPES.needle, refM: 4 } })).toEqual(["x"]);
  });

  it("a zone's or buff's linger is read from the sim, every other linger is authored", () => {
    for (const d of ABILITY_DEFS) {
      const set = VFX_SETS[vfxSetIndex(d.id)];
      if (set === undefined) continue;
      const simLived =
        d.deliveryKind === "aura" ||
        d.deliveryKind === "ground_zone" ||
        d.deliveryKind === "self_buff";
      if (simLived) expect(set.linger, d.id).toEqual({ lifetimeFrom: "sim" });
      else if (set.linger !== undefined) expect(set.linger.lifetimeFrom, d.id).toBe("authored");
    }
  });
});
