// R-25.1, R-25.2, R-25.3, R-25.11, R-25.12: every skill has one distinct effect set, and each
// check fails when the registry is wrong (a missing set, a duplicated shape, an over-long cast, a
// wide or long glow on an ultimate's ground, a reach that is not its content record's).
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS } from "@/content/abilities";
import { CHARACTER_DEFS } from "@/content/creatures";
import { DASH_STYLE_KEYS } from "@/content/keys";
import {
  PRIM_AXIS,
  SET_REACH,
  SIZE_BOOST,
  VFX_CAST_MAX_S,
  VFX_COLOUR_TOKENS,
  VFX_IMPACT_MAX_S,
  VFX_LINGER_MAX_S,
  VFX_LAYERS_MAX,
  VFX_PRIM_INSTANCES_PER_EFFECT_MAX,
  VFX_SETS,
  VFX_SHAPES,
  VFX_SPRITES,
  VFX_ULT_CAST_MAX_S,
  VFX_ULT_IMPACT_MAX_S,
  VFX_ULT_LINGER_MAX_S,
  VFX_ULT_PARTS_MAX,
  VFX_ULT_TRAVEL_MAX_S,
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
/** D-652: a max-level set belongs to its base skill's record. */
function baseSkillOf(skillId: string): string {
  return VFX_SETS.find((s) => s.skillId === skillId)?.variantOf ?? skillId;
}
function elementOf(skillId: string): string {
  const id = baseSkillOf(skillId);
  return DASH_ELEMENT[id] ?? ABILITY_DEFS.find((d) => d.id === id)!.element;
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
/**
 * R-25.3, R-25.11: an ultimate's set has the longer bounds, every other set the R-25.7 ones. An
 * ultimate's travel phase is authored, so it has a bound; any other travel lives as long as its
 * projectile or movement.
 */
const overlong = (sets: readonly VfxSetDef[]): string[] =>
  sets
    .filter((s) => {
      const ult = isUltimate(s);
      const cast = ult ? VFX_ULT_CAST_MAX_S : VFX_CAST_MAX_S;
      const impact = ult ? VFX_ULT_IMPACT_MAX_S : VFX_IMPACT_MAX_S;
      const linger = ult ? VFX_ULT_LINGER_MAX_S : VFX_LINGER_MAX_S;
      return (
        (s.castS ?? 0) > cast ||
        (ult && (s.travelS ?? 0) > VFX_ULT_TRAVEL_MAX_S) ||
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
/** R-25.11 (`13` §7.3): the widest filled disc, metres, and the longest body glow, seconds. */
const FILLED_DISC_MAX_M = 2;
const BODY_GLOW_MAX_S = 0.5;
/** Single atlas cells drawn as a filled disc (a flipbook or an outline is not one). */
const DISC_CELLS = new Set(["glow", "scorch"]);
const isDisc = (l: Layer): boolean =>
  l.prim === "glow" ||
  l.prim === "saw" ||
  (l.prim === "sprite" && l.frames === 0 && DISC_CELLS.has(VFX_SPRITES[l.sprite]!));
/** The sim lifetime a zone's or buff's linger plays (R-25.3), as `playLingerAtCast` reads it. */
function simLifeS(skillId: string): number {
  const d = ABILITY_DEFS.find((a) => a.id === skillId);
  if (d === undefined) return 0;
  return d.areaDurationS > 0 ? d.areaDurationS : (d.buffDurationS ?? 0);
}
/**
 * A layer's widest drawn diameter, metres, as layout draws it at scale 1: a flat part spans twice
 * its radius, a reach layer's radius scaled by reach ÷ `refM` (R-25.12) and any other by the size
 * factor (R-25.8); a billboard spans its size times the size factor and its largest flicker wobble.
 */
function drawnDiameterM(l: Layer, reachScale: number): number {
  if (PRIM_AXIS[l.prim] === "flat")
    return 2 * Math.max(l.r0, l.r1) * (l.reach ? reachScale : SIZE_BOOST);
  return Math.max(l.size0, l.size1) * SIZE_BOOST * (1 + 0.22 * l.flicker);
}
/**
 * R-25.11 (`13` §7.3): for each ultimate's set, every layer of its ground body (its travel and
 * linger phases) that is a filled disc wider than 2 m drawn, or a glow visible longer than 0.5 s.
 * A part with no stagger offset lives its whole phase, so a glow's visible life is the phase's.
 */
function glaring(sets: readonly VfxSetDef[], shapes: Readonly<Record<string, ShapeDef>>): string[] {
  const out: string[] = [];
  for (const s of sets) {
    if (!isUltimate(s)) continue;
    const d = shapes[s.shape]!;
    const reach = SET_REACH[vfxSetIndex(s.skillId)] ?? 0;
    const m = d.refM !== undefined && d.refM > 0 && reach > 0 ? reach / d.refM : 1;
    const lingerS =
      s.linger === undefined
        ? 0
        : s.linger.lifetimeFrom === "sim"
          ? simLifeS(s.skillId)
          : s.linger.lifetimeS;
    const body: [string, readonly Layer[], number][] = [
      ["body", d.body, s.travelS ?? 0],
      ["linger", d.linger ?? d.body, lingerS],
    ];
    for (const [phase, layers, lifeS] of body) {
      if (!(lifeS > 0)) continue;
      layers.forEach((l, i) => {
        if (isDisc(l) && drawnDiameterM(l, m) > FILLED_DISC_MAX_M)
          out.push(`${s.id}.${phase}[${i}] disc`);
        if (l.prim === "glow" && lifeS > BODY_GLOW_MAX_S) out.push(`${s.id}.${phase}[${i}] glow`);
      });
    }
  }
  return out;
}
/**
 * R-25.12: the sets whose shape's `refM` is not its skill's reach in the content record (the
 * range of a cone or a line, else the radius), or whose reach layers' outer radius is not `refM`.
 */
function refMismatch(
  sets: readonly VfxSetDef[],
  shapes: Readonly<Record<string, ShapeDef>>,
): string[] {
  const out: string[] = [];
  for (const s of sets) {
    const d = shapes[s.shape]!;
    if (d.refM === undefined) continue;
    const a = ABILITY_DEFS.find((x) => x.id === (s.variantOf ?? s.skillId));
    const reach =
      a === undefined
        ? 0
        : a.shape === "cone" || a.deliveryKind === "ground_line"
          ? a.range
          : a.radiusM;
    const reachLayers = [d.body, d.cast ?? [], d.hit ?? [], d.linger ?? []]
      .flat()
      .filter((l) => l.reach);
    const outer = Math.max(...reachLayers.map((l) => Math.max(l.r0, l.r1) + l.along));
    if (d.refM !== reach || outer !== d.refM) out.push(s.id);
  }
  return out;
}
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

  it("R-25.11: an ultimate's travel phase is within VFX_ULT_TRAVEL_MAX_S; another set's travel is not bounded here", () => {
    const pyre = VFX_SETS.find((s) => s.skillId === "pyre_cataclysm")!;
    expect(overlong([{ ...pyre, travelS: VFX_ULT_TRAVEL_MAX_S }])).toEqual([]);
    expect(overlong([{ ...pyre, travelS: VFX_ULT_TRAVEL_MAX_S + 0.01 }])).toEqual([pyre.id]);
    // A projectile's flight lives as long as its projectile (R-25.3).
    expect(overlong([{ ...VFX_SETS[0]!, travelS: VFX_ULT_TRAVEL_MAX_S + 1 }])).toEqual([]);
  });

  it("R-25.11 (13 §7.3): no ultimate's ground body draws a filled disc wider than 2 m or a glow longer than 0.5 s", () => {
    expect(glaring(VFX_SETS, VFX_SHAPES)).toEqual([]);
    const pyre = VFX_SHAPES.fire_pillar;
    const linger = pyre.linger!;
    const withLinger = (layers: readonly Layer[]) => ({
      ...VFX_SHAPES,
      fire_pillar: { ...pyre, linger: layers },
    });
    // A 16 m filled glow over the pyre's 1.4 s linger is caught by both halves.
    const wide: Layer = {
      ...linger[0]!,
      prim: "glow",
      size0: 16 / SIZE_BOOST,
      size1: 16 / SIZE_BOOST,
      reach: false,
    };
    expect(glaring(VFX_SETS, withLinger([...linger, wide]))).toEqual([
      "vfx_pyre_cataclysm.linger[3] disc",
      "vfx_pyre_cataclysm.linger[3] glow",
    ]);
    // A reach saw disc is measured at its drawn radius: 1.2 m at refM is 2.4 m across.
    const saw: Layer = { ...linger[0]!, prim: "saw", r0: 1.2, r1: 1.2 };
    expect(glaring(VFX_SETS, withLinger([saw]))).toEqual(["vfx_pyre_cataclysm.linger[0] disc"]);
    expect(glaring(VFX_SETS, withLinger([{ ...saw, r0: 0.9, r1: 0.9 }]))).toEqual([]);
    // A small glow passes the size half but not the life half; on a short phase it passes both.
    const small: Layer = { ...wide, size0: 0.5, size1: 0.5, flicker: 0 };
    expect(glaring(VFX_SETS, withLinger([small]))).toEqual(["vfx_pyre_cataclysm.linger[0] glow"]);
    const cone = VFX_SHAPES.giant_cone;
    const shortTravel = VFX_SETS.map((s) =>
      s.skillId === "sundering_arc" ? { ...s, travelS: BODY_GLOW_MAX_S } : s,
    );
    const coneBody = { ...VFX_SHAPES, giant_cone: { ...cone, body: [small] } };
    expect(glaring(shortTravel, coneBody)).toEqual([]);
    // A glow on a sim-lived linger (the gale's buff) is measured over the buff's lifetime.
    const gale = VFX_SHAPES.orbit_ribbons;
    expect(simLifeS("quickening_gale")).toBeGreaterThan(BODY_GLOW_MAX_S);
    expect(glaring(VFX_SETS, { ...VFX_SHAPES, orbit_ribbons: { ...gale, body: [small] } })).toEqual(
      ["vfx_quickening_gale.linger[0] glow"],
    );
  });

  it("R-25.12: each reach shape's refM is its skill's reach in the content record, and its outer radius", () => {
    expect(refMismatch(VFX_SETS, VFX_SHAPES)).toEqual([]);
    expect(VFX_SETS.filter((s) => VFX_SHAPES[s.shape].refM !== undefined)).toHaveLength(9); // D-652: 7 sets and the 2 max-level ones
    // Both directions: a refM off the record, and a reach layer past refM, are caught.
    const pyre = VFX_SHAPES.fire_pillar;
    expect(refMismatch(VFX_SETS, { ...VFX_SHAPES, fire_pillar: { ...pyre, refM: 9 } })).toEqual([
      "vfx_pyre_cataclysm",
    ]);
    const past: Layer = { ...pyre.body[0]!, r1: 11 };
    const pastBody = { ...pyre, body: [past, ...pyre.body.slice(1)] };
    expect(refMismatch(VFX_SETS, { ...VFX_SHAPES, fire_pillar: pastBody })).toEqual([
      "vfx_pyre_cataclysm",
    ]);
    // A line reads its range, not its radius.
    const line = ABILITY_DEFS.find((a) => a.id === "thornline_eruption")!;
    expect(line.range).not.toBe(line.radiusM);
    const lineAtRadius = { ...VFX_SHAPES.line_spikes, refM: line.radiusM };
    expect(refMismatch(VFX_SETS, { ...VFX_SHAPES, line_spikes: lineAtRadius })).toEqual([
      "vfx_thornline_eruption",
    ]);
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
