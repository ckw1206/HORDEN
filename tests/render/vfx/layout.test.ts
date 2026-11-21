// `22` §3–§4, R-25.1, R-25.2, R-25.8: every skill's effect draws, in its element's colours, and no
// two skills draw the same thing.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS } from "@/content/abilities";
import {
  FX_FLOATS,
  MATRIX_FLOATS,
  PHASE_CAST,
  PHASE_IMPACT,
  PHASE_LINGER,
  PHASE_TRAVEL,
  POOL_SKILL_VFX_CAPACITY,
  VFX_PRIM_INSTANCES_PER_EFFECT_MAX,
  RGB_FLOATS,
  VFX_BURSTS,
  VFX_ATLAS_PX,
  VFX_COLOURS,
  VFX_COLOUR_TOKENS,
  VFX_LAYERS_MAX,
  VFX_MUZZLES,
  VFX_PARTS_MAX,
  VFX_ULT_PARTS_MAX,
  SET_REACH,
  VFX_PRIMS,
  VFX_SETS,
  VFX_SHAPES,
  VFX_SHAPE_KEYS,
  VFX_SPRITES,
  createEffectPool,
  layersOf,
  layoutEffects,
  playLinger,
  shapeIndex,
  type VfxColourToken,
} from "@/render/effects";

function buffers() {
  const cap = POOL_SKILL_VFX_CAPACITY * VFX_PRIM_INSTANCES_PER_EFFECT_MAX;
  return {
    mats: VFX_PRIMS.map(() => new Float32Array(cap * MATRIX_FLOATS)),
    cols: VFX_PRIMS.map(() => new Float32Array(cap * RGB_FLOATS)),
    fxs: VFX_PRIMS.map(() => new Float32Array(cap * FX_FLOATS)),
    counts: new Int32Array(VFX_PRIMS.length),
  };
}

function run(
  shape: string,
  colour: number,
  phase: number,
  tNow: number,
  reduced = false,
  life = 1,
) {
  const pool = createEffectPool();
  pool.spawn(0, shapeIndex(shape as never), colour, phase, life, 0, 0, 0, 3, 0, 0, 1, -1, false);
  pool.update(tNow);
  const b = buffers();
  layoutEffects(pool, b.mats, b.cols, b.fxs, b.counts, reduced);
  return b;
}

/** The layout of one shape played in one phase, as a comparable string. */
function fingerprint(shape: string, colour: number, phase: number, tNow: number): string {
  const b = run(shape, colour, phase, tNow);
  const out: number[] = [];
  b.counts.forEach((n, p) => {
    out.push(p, n);
    for (let i = 0; i < n; i += 1) {
      out.push(
        ...Array.from(b.mats[p]!.slice(i * MATRIX_FLOATS, (i + 1) * MATRIX_FLOATS)),
        ...Array.from(b.cols[p]!.slice(i * RGB_FLOATS, (i + 1) * RGB_FLOATS)),
      );
    }
  });
  return out.map((v) => v.toFixed(3)).join(",");
}

const hex = (v: number): number[] =>
  [(v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff].map((c) => c / 255);
const near = (a: ArrayLike<number>, o: number, want: number[]): boolean =>
  want.every((w, k) => Math.abs(a[o + k]! - w) < 1e-6);
const SMOKE = [0.62, 0.58, 0.64];
// The steel of a Physical arrow's shaft (R-32.3).
const STEEL = [0.42, 0.52, 0.68];
// The dark of a ground mark, a crack or an under-stroke (R-32.5, R-25.11).
const DARK = [0.1, 0.08, 0.08];

describe("effect layout", () => {
  it("every set's shape draws something in every phase it plays, finite", () => {
    for (const s of VFX_SETS) {
      const colour = VFX_COLOUR_TOKENS.indexOf(s.colour);
      for (const phase of [PHASE_CAST, PHASE_TRAVEL, PHASE_IMPACT, PHASE_LINGER]) {
        const b = run(s.shape, colour, phase, 0.12, false, 0.4);
        const total = b.counts.reduce((a, n) => a + n, 0);
        expect(total, `${s.id} phase ${phase}`).toBeGreaterThan(0);
        for (let p = 0; p < VFX_PRIMS.length; p += 1) {
          for (let i = 0; i < b.counts[p]! * MATRIX_FLOATS; i += 1)
            expect(Number.isFinite(b.mats[p]![i])).toBe(true);
          for (let i = 0; i < b.counts[p]! * FX_FLOATS; i += 1)
            expect(Number.isFinite(b.fxs[p]![i])).toBe(true);
        }
      }
    }
  });

  it("R-25.2: every instance is drawn in its element's colours, never a stray white", () => {
    // The regression this guards: instance colours that do not reach the buffer, or are all one
    // colour, draw every skill white. Each non-physical element's primary must be written, and
    // nothing outside the token's primary, accent, the shared smoke grey and the arrow steel may be.
    for (const token of VFX_COLOUR_TOKENS) {
      const idx = VFX_COLOUR_TOKENS.indexOf(token);
      const allowed = [
        hex(VFX_COLOURS[token].primary),
        hex(VFX_COLOURS[token].accent),
        SMOKE,
        STEEL,
        DARK,
      ];
      for (const set of VFX_SETS.filter((s) => s.colour === token)) {
        let primary = 0;
        for (const phase of [PHASE_CAST, PHASE_TRAVEL, PHASE_IMPACT, PHASE_LINGER]) {
          const b = run(set.shape, idx, phase, 0.1, false, 0.4);
          for (let p = 0; p < VFX_PRIMS.length; p += 1) {
            for (let i = 0; i < b.counts[p]!; i += 1) {
              expect(
                allowed.some((c) => near(b.cols[p]!, i * RGB_FLOATS, c)),
                `${set.id} phase ${phase}`,
              ).toBe(true);
              if (near(b.cols[p]!, i * RGB_FLOATS, allowed[0]!)) primary += 1;
            }
          }
        }
        expect(primary, `${set.id} draws its element's primary colour`).toBeGreaterThan(0);
      }
    }
    // Both directions: a fire effect is not the water colour.
    const fire = run("smoke_bolt", VFX_COLOUR_TOKENS.indexOf("fire"), PHASE_TRAVEL, 0.1);
    expect(near(fire.cols[VFX_PRIMS.indexOf("comet")]!, 0, hex(VFX_COLOURS.water.primary))).toBe(
      false,
    );
  });

  it("R-25.8: look records stay within the layer, part and per-primitive caps", () => {
    // R-25.11: an ultimate's shape may put more parts in one layer.
    const ultShapes = new Set<string>(
      VFX_SETS.filter((s) => ABILITY_DEFS.find((d) => d.id === s.skillId)?.isUltimate).map(
        (s) => s.shape,
      ),
    );
    expect(ultShapes.size).toBe(3);
    for (const key of VFX_SHAPE_KEYS) {
      const def = VFX_SHAPES[key];
      const partsMax = ultShapes.has(key) ? VFX_ULT_PARTS_MAX : VFX_PARTS_MAX;
      for (let c = 0; c < VFX_COLOUR_TOKENS.length; c += 1) {
        for (const phase of [PHASE_CAST, PHASE_TRAVEL, PHASE_IMPACT, PHASE_LINGER]) {
          const layers = layersOf(shapeIndex(key), c, phase);
          expect(layers.length, `${key}/${phase}`).toBeLessThanOrEqual(VFX_LAYERS_MAX);
          const perPrim = new Map<string, number>();
          for (const l of layers) {
            expect(l.parts).toBeGreaterThanOrEqual(1);
            expect(l.parts, `${key}/${phase}`).toBeLessThanOrEqual(partsMax);
            expect(l.alpha).toBeLessThanOrEqual(1);
            perPrim.set(l.prim, (perPrim.get(l.prim) ?? 0) + l.parts);
          }
          for (const [prim, n] of perPrim)
            expect(n, `${key}/${phase} ${prim}`).toBeLessThanOrEqual(
              VFX_PRIM_INSTANCES_PER_EFFECT_MAX,
            );
        }
      }
      expect(def.body.length).toBeGreaterThan(0);
    }
    for (const table of [VFX_MUZZLES, VFX_BURSTS]) {
      for (const token of VFX_COLOUR_TOKENS)
        expect(table[token].length).toBeLessThanOrEqual(VFX_LAYERS_MAX);
    }
  });

  it("R-25.2: each element's burst and muzzle carry its motion signature and differ", () => {
    const sig: Record<VfxColourToken, string> = {
      physical: "streak",
      fire: "flame",
      water: "ring",
      lightning: "bolt",
      earth: "spike",
      poison: "orb",
      shadow: "orb",
      wind: "streak",
      arcane: "glow",
    };
    for (const token of VFX_COLOUR_TOKENS) {
      expect(
        VFX_BURSTS[token].some((l) => l.prim === sig[token]),
        `${token} burst`,
      ).toBe(true);
    }
    for (const table of [VFX_BURSTS, VFX_MUZZLES]) {
      const rows = VFX_COLOUR_TOKENS.map((t) => JSON.stringify(table[t]));
      expect(new Set(rows).size).toBe(rows.length);
    }
    // Fire lifts (a rising part); water falls (gravity); lightning flickers; shadow pulls inward.
    expect(VFX_BURSTS.fire.some((l) => l.rise > 0)).toBe(true);
    expect(VFX_BURSTS.water.some((l) => l.gravity > 0)).toBe(true);
    expect(VFX_BURSTS.lightning.some((l) => l.flicker > 0)).toBe(true);
    expect(VFX_BURSTS.shadow.some((l) => l.r1 < l.r0)).toBe(true);
  });

  it("R-32.3: a cast and an impact are the skill's own look, not the element's muzzle and burst", () => {
    const fire = VFX_COLOUR_TOKENS.indexOf("fire");
    expect(layersOf(shapeIndex("needle"), fire, PHASE_IMPACT)).toBe(VFX_SHAPES.needle.hit);
    expect(layersOf(shapeIndex("needle"), fire, PHASE_CAST)).toBe(VFX_SHAPES.needle.cast);
    expect(VFX_SHAPES.needle.hit).not.toBe(VFX_BURSTS.fire);
    expect(VFX_SHAPES.needle.cast).not.toBe(VFX_MUZZLES.fire);
    expect(layersOf(shapeIndex("needle"), fire, PHASE_TRAVEL)).toBe(VFX_SHAPES.needle.body);
    expect(layersOf(shapeIndex("ice_crystal"), fire, PHASE_IMPACT)).toBe(
      VFX_SHAPES.ice_crystal.hit,
    );
  });

  it("no two skills draw the same picture", () => {
    const seen = new Map<string, string>();
    for (const key of VFX_SHAPE_KEYS) {
      const fp = [PHASE_CAST, PHASE_TRAVEL, PHASE_IMPACT]
        .map((ph) => fingerprint(key, 1, ph, 0.3))
        .join("|");
      expect(seen.get(fp), `${key} == ${seen.get(fp)}`).toBeUndefined();
      seen.set(fp, key);
    }
    // The body alone tells the sets apart.
    const bodies = new Set(VFX_SHAPE_KEYS.map((k) => fingerprint(k, 1, PHASE_TRAVEL, 0.4)));
    expect(bodies.size).toBe(VFX_SHAPE_KEYS.length);
  });

  it("a projectile draws an arrow, a glow and a trail", () => {
    const b = run("needle", 0, PHASE_TRAVEL, 0.3);
    for (const prim of ["arrow", "glow", "streak"]) {
      expect(b.counts[VFX_PRIMS.indexOf(prim as never)], prim).toBeGreaterThan(0);
    }
  });

  it("an effect fades out: its parts shrink toward the end of the life", () => {
    const flame = VFX_PRIMS.indexOf("flame");
    const pool = createEffectPool();
    pool.spawn(0, shapeIndex("fire_pillar"), 1, PHASE_TRAVEL, 1, 0, 0, 0, 0, 0, 0, 1, -1, false);
    pool.update(0.3);
    const b = buffers();
    layoutEffects(pool, b.mats, b.cols, b.fxs, b.counts, false);
    // A flame's height is the matrix's y scale; its opacity is the first effect parameter.
    const early = b.mats[flame]![5]!;
    const earlyA = b.fxs[flame]![0]!;
    pool.update(0.6);
    layoutEffects(pool, b.mats, b.cols, b.fxs, b.counts, false);
    expect(b.mats[flame]![5]!).toBeLessThan(early);
    expect(b.fxs[flame]![0]!).toBeLessThanOrEqual(earlyA);
    pool.update(0.2);
    layoutEffects(pool, b.mats, b.cols, b.fxs, b.counts, false);
    expect(b.counts[flame]).toBe(0);
  });

  it("R-25.6: reduced motion stops the spin, the flicker and shrinks short flashes", () => {
    const go = (reduced: boolean) => {
      const b = run("spin_shard", 2, PHASE_TRAVEL, 0.04, reduced, 0.08);
      const crystal = VFX_PRIMS.indexOf("crystal");
      return {
        m: Array.from(b.mats[crystal]!.slice(0, MATRIX_FLOATS)),
        f: b.fxs[VFX_PRIMS.indexOf("streak")]![3]!,
      };
    };
    const full = go(false);
    const reduced = go(true);
    expect(reduced.m).not.toEqual(full.m);
    expect(reduced.m[5]!).toBeLessThan(full.m[5]!);
    const fl = (reduce: boolean) =>
      run("ember_orb", 1, PHASE_TRAVEL, 0.1, reduce).fxs[VFX_PRIMS.indexOf("comet")]![3]!;
    expect(fl(false)).toBeGreaterThan(0);
    expect(fl(true)).toBe(0);
  });

  it("a repeating layer cycles and a growing layer starts small", () => {
    const early = run("arrow_rain", 0, PHASE_LINGER, 0.1, false, 4);
    const late = run("arrow_rain", 0, PHASE_LINGER, 1.7, false, 4);
    const arrow = VFX_PRIMS.indexOf("arrow");
    expect(early.counts[arrow]).toBeGreaterThan(0);
    expect(Array.from(early.mats[arrow]!.slice(12, 15))).not.toEqual(
      Array.from(late.mats[arrow]!.slice(12, 15)),
    );
    const grow0 = run("ice_flower", 2, PHASE_LINGER, 0.05, false, 4);
    const grow1 = run("ice_flower", 2, PHASE_LINGER, 1.2, false, 4);
    const crystal = VFX_PRIMS.indexOf("crystal");
    expect(grow0.mats[crystal]![5]!).toBeLessThan(grow1.mats[crystal]![5]!);
  });
});

describe("R-25.12 reach scaling", () => {
  /** The live parts of `prim` for the pyre's waves at a reach of `reachM`. */
  function waves(reachM: number) {
    const set = VFX_SETS.findIndex((s) => s.skillId === "pyre_cataclysm");
    const saved = SET_REACH[set]!;
    SET_REACH[set] = reachM;
    try {
      const pool = createEffectPool();
      // A flight of 3 m east: a reach layer stays at the cast origin.
      pool.spawn(
        set,
        shapeIndex("fire_pillar"),
        1,
        PHASE_TRAVEL,
        VFX_SETS[set]!.travelS!,
        0,
        0,
        0,
        3,
        0,
        0,
        1,
        -1,
        false,
      );
      pool.update(0.5);
      const b = buffers();
      layoutEffects(pool, b.mats, b.cols, b.fxs, b.counts, false);
      return b;
    } finally {
      SET_REACH[set] = saved;
    }
  }

  it("R-25.12: a reach layer at twice its refM doubles its radii and keeps its part sizes", () => {
    const refM = VFX_SHAPES.fire_pillar.refM!;
    const base = waves(refM);
    const twice = waves(2 * refM);
    const ring = VFX_PRIMS.indexOf("ring");
    const flame = VFX_PRIMS.indexOf("flame");
    expect(base.counts[ring]).toBeGreaterThan(0);
    expect(base.counts[flame]).toBe(16);
    // A ring's radius is its matrix's x scale.
    expect(twice.mats[ring]![0]! / base.mats[ring]![0]!).toBeCloseTo(2, 5);
    for (let i = 0; i < base.counts[flame]!; i += 1) {
      const o = i * MATRIX_FLOATS;
      const d0 = Math.hypot(base.mats[flame]![o + 12]!, base.mats[flame]![o + 14]!);
      const d1 = Math.hypot(twice.mats[flame]![o + 12]!, twice.mats[flame]![o + 14]!);
      expect(d1 / d0).toBeCloseTo(2, 5);
      // The flame's height (the y column) is a part size: unchanged.
      expect(twice.mats[flame]![o + 5]!).toBeCloseTo(base.mats[flame]![o + 5]!, 6);
    }
  });

  it("R-25.12: at its refM a reach ring draws the true radius, centred on the cast origin", () => {
    const base = waves(VFX_SHAPES.fire_pillar.refM!);
    const ring = VFX_PRIMS.indexOf("ring");
    const row = VFX_SHAPES.fire_pillar.body[0]!;
    // The first wave at 0.5 s of the travel phase, its radius unboosted (R-25.12).
    const travel = VFX_SETS.find((s) => s.skillId === "pyre_cataclysm")!.travelS!;
    const want = row.r0 + (row.r1 - row.r0) * (0.5 / travel);
    expect(base.mats[ring]![0]!).toBeCloseTo(want, 4);
    expect(base.mats[ring]![12]!).toBeCloseTo(0, 6);
    expect(base.mats[ring]![14]!).toBeCloseTo(0, 6);
  });
});

describe("R-25.9 sprite atlas", () => {
  const dir = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../../../src/render/effects/assets/kenney",
  );

  it("the atlas is one small 512-px greyscale PNG with a CC0 licence beside it", () => {
    const png = readFileSync(resolve(dir, "atlas.png"));
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([VFX_ATLAS_PX, VFX_ATLAS_PX]);
    expect(png.length).toBeLessThan(150_000);
    expect(readFileSync(resolve(dir, "License.txt"), "utf8")).toContain("CC0");
  });

  it("every sprite layer names a cell of the atlas, and the layout writes it per instance", () => {
    const tables = [...Object.values(VFX_MUZZLES), ...Object.values(VFX_BURSTS)];
    const layers = [
      ...tables.flat(),
      ...Object.values(VFX_SHAPES).flatMap((d) => [
        ...d.body,
        ...(("hit" in d ? d.hit : undefined) ?? []),
      ]),
    ].filter((l) => l.prim === "sprite");
    expect(layers.length).toBeGreaterThan(15);
    for (const l of layers) {
      expect(Number.isInteger(l.sprite)).toBe(true);
      expect(l.sprite).toBeGreaterThanOrEqual(0);
      // A flipbook layer names the first of its frames in the flipbook atlas (R-32.1).
      if (l.frames > 0) expect(l.sprite + l.frames).toBeLessThanOrEqual(64);
      else expect(l.sprite).toBeLessThan(VFX_SPRITES.length);
    }
    const b = run("needle", VFX_COLOUR_TOKENS.indexOf("lightning"), PHASE_IMPACT, 0.05, false, 0.4);
    const sprite = VFX_PRIMS.indexOf("sprite");
    expect(b.counts[sprite]).toBeGreaterThan(0);
    // The needle's impact plays the spark flipbook: the word is its first cell, 64 × the frames and
    // 1024 × the fps (R-32.1).
    const spark = VFX_SHAPES.needle.hit!.find((l) => l.prim === "sprite")!;
    expect(b.fxs[sprite]![3]).toBe(spark.sprite + 64 * spark.frames + 1024 * spark.fps);
    expect(spark.frames).toBeGreaterThan(0);
    // A sprite's rotation is the part's heading; every other primitive keeps its seed and flicker.
    const flame = run("ember_orb", VFX_COLOUR_TOKENS.indexOf("fire"), PHASE_TRAVEL, 0.1);
    const comet = VFX_PRIMS.indexOf("comet");
    expect(flame.fxs[comet]![3]).toBeGreaterThan(0);
    expect(flame.fxs[comet]![3]).toBeLessThanOrEqual(1);
    expect(flame.fxs[comet]![3]).not.toBe(VFX_SPRITES.indexOf("lightning"));
    // The same layer under two headings rotates the sprite and nothing else.
    const turned = (yaw: number) => {
      const pool = createEffectPool();
      pool.spawn(0, shapeIndex("needle"), 3, PHASE_IMPACT, 0.4, 0, 0, 0, 0, 0, yaw, 1, -1, false);
      pool.update(0.05);
      const bb = buffers();
      layoutEffects(pool, bb.mats, bb.cols, bb.fxs, bb.counts, false);
      return bb.fxs[sprite]![2]!;
    };
    expect(turned(1)).toBeCloseTo(turned(0) + 1, 5);
  });

  it("ice shatters into code-built crystal shards and cold sparkle sprites", () => {
    for (const key of ["spin_shard", "ice_crystal", "ice_flower"] as const) {
      const hit = VFX_SHAPES[key].hit ?? [];
      expect(
        hit.some((l) => l.prim === "crystal") ||
          VFX_SHAPES[key].body.some((l) => l.prim === "crystal"),
        key,
      ).toBe(true);
      expect(
        hit.some((l) => l.prim === "sprite" && l.sprite === VFX_SPRITES.indexOf("sparkle")),
      ).toBe(true);
    }
  });
});

describe("R-25.11, R-25.12 an ultimate's ground body", () => {
  /** Every part's primitive and ground position in `pool`, laid out now. */
  const positions = (pool: ReturnType<typeof createEffectPool>): number[][] => {
    const b = buffers();
    layoutEffects(pool, b.mats, b.cols, b.fxs, b.counts, false);
    const out: number[][] = [];
    b.counts.forEach((n, p) => {
      for (let i = 0; i < n; i += 1) {
        const o = i * MATRIX_FLOATS;
        out.push([p, b.mats[p]![o + 12]!, b.mats[p]![o + 14]!]);
      }
    });
    return out;
  };

  it("R-25.12: a cone's or a line's linger spawned at yaw θ is its yaw-0 linger turned by θ", () => {
    const theta = 0.9;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    for (const skillId of ["sundering_arc", "thornline_eruption"]) {
      const at = (yaw: number) => {
        const pool = createEffectPool();
        expect(playLinger(pool, skillId, 0, 0, 0, 0, yaw), skillId).toBe(true);
        pool.update(0.2);
        return positions(pool);
      };
      const straight = at(0);
      const turned = at(theta);
      expect(turned.length, skillId).toBe(straight.length);
      expect(
        straight.some(([, x, z]) => Math.hypot(x!, z!) > 1),
        skillId,
      ).toBe(true);
      // The heading is (sin yaw, cos yaw): a turn by θ maps (x, z) to (x cos θ + z sin θ, z cos θ − x sin θ).
      straight.forEach(([p, x, z], i) => {
        expect(turned[i]![0]).toBe(p);
        expect(turned[i]![1]!, `${skillId} part ${i}`).toBeCloseTo(x! * c + z! * s, 4);
        expect(turned[i]![2]!, `${skillId} part ${i}`).toBeCloseTo(z! * c - x! * s, 4);
      });
    }
  });

  it("R-25.11: every reach ring of an ultimate's body or linger is a perimeter ring with its own band", () => {
    let rings = 0;
    for (const set of VFX_SETS) {
      if (ABILITY_DEFS.find((d) => d.id === set.skillId)?.isUltimate !== true) continue;
      const d = VFX_SHAPES[set.shape];
      for (const l of [...d.body, ...(d.linger ?? [])]) {
        if (l.prim !== "ring" || !l.reach) continue;
        rings += 1;
        expect(l.band, set.id).toBeGreaterThan(0);
      }
    }
    expect(rings).toBe(2);
  });

  it("R-25.11: the pyre's rings draw their band at its authored width however far they have spread", () => {
    const set = VFX_SETS.findIndex((d) => d.skillId === "pyre_cataclysm");
    const def = VFX_SETS[set]!;
    const ring = VFX_PRIMS.indexOf("ring");
    /** Each ring part's drawn outer radius and band width, metres. */
    const bands = (phase: number, life: number, at: number): [number, number][] => {
      const pool = createEffectPool();
      pool.spawn(set, shapeIndex(def.shape), 0, phase, life, 0, 0, 0, 0, 0, 0, 1, -1, false);
      pool.update(at);
      const b = buffers();
      layoutEffects(pool, b.mats, b.cols, b.fxs, b.counts, false);
      const out: [number, number][] = [];
      for (let i = 0; i < b.counts[ring]!; i += 1) {
        const o = i * MATRIX_FLOATS;
        const rr = Math.hypot(b.mats[ring]![o]!, b.mats[ring]![o + 2]!);
        out.push([rr, rr * (1 - b.fxs[ring]![i * FX_FLOATS + 3]!)]);
      }
      return out;
    };
    const travel = def.travelS!;
    const wave = VFX_SHAPES.fire_pillar.body.find((l) => l.prim === "ring")!;
    const scorch = VFX_SHAPES.fire_pillar.linger!.find((l) => l.prim === "ring")!;
    // Early and late in the waves, and the scorch ring at the full reach.
    const early = bands(PHASE_TRAVEL, travel, travel * 0.3);
    const late = bands(PHASE_TRAVEL, travel, travel * 0.9);
    const linger = bands(PHASE_LINGER, 1.4, 1.05);
    expect(early.length).toBeGreaterThan(0);
    expect(late).toHaveLength(3);
    const reachOf = (rows: [number, number][]) => Math.max(...rows.map(([rr]) => rr));
    expect(reachOf(late)).toBeGreaterThan(reachOf(early) * 1.5);
    let checked = 0;
    for (const [rr, band] of [...early, ...late]) {
      if (rr * 0.3 <= wave.band) continue;
      expect(band).toBeCloseTo(wave.band, 4);
      checked += 1;
    }
    expect(checked).toBeGreaterThanOrEqual(3);
    expect(linger[0]![0]).toBeGreaterThan(9);
    expect(linger[0]![1]).toBeCloseTo(scorch.band, 4);
  });
});
