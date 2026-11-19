/**
 * The attack telegraphs (`R-30`): the shape each registry key draws, the fill that follows the
 * wind-up's ticks (R-30.2), the severity colours (R-30.4), the pool and its release (R-30.5), and
 * the registry's completeness over the content (R-30.3).
 */
import { describe, expect, it } from "vitest";
import { Color, type BufferAttribute, type InstancedMesh } from "three";
import { ATTACK_ROW, ATTACK_ROW_FLOATS } from "@/core/contracts";
import { ENEMY_DEFS } from "@/content/enemies";
import { BOSS_DEFS } from "@/content/bosses";
import {
  TELEGRAPH_AIM_WIDTH_M,
  TELEGRAPH_ATTACK_ROWS_MAX,
  TELEGRAPH_BURST_TICKS,
  TELEGRAPH_CANCEL_FADE_TICKS,
  TELEGRAPH_COLOURS,
  TELEGRAPH_DECAL_CAP,
  TELEGRAPH_KEYS,
  TELEGRAPH_MELEE_ARC_HALF_DEG,
  TELEGRAPH_RING_INNER_FRAC,
  TELEGRAPH_ROW_FLOATS,
  TELEGRAPH_STYLES,
  attackTellOf,
  createTelegraphDecals,
  forEachAttackTell,
  type TelegraphFrame,
  type TelegraphSeverity,
} from "@/render/world";
import { minAllocatedBytesPerCall } from "../alloc-guard";

const CIRCLE = 0;
const CONE = 1;
const LINE = 2;
const RING = 3;

interface Attack {
  key: string;
  start: number;
  end: number;
  x?: number;
  z?: number;
  yaw?: number;
  reach?: number;
  shape?: number;
  /** The attacker's entity row; each attack gets its own handle. */
  row?: number;
}

/** A frame at `tick` carrying `attacks` and optional ground rows `[x, z, radius, start, end, key]`. */
function frameOf(
  tick: number,
  alpha: number,
  attacks: readonly Attack[],
  ground: readonly (readonly [number, number, number, number, number, string])[] = [],
): TelegraphFrame {
  const rows = new Float32Array(Math.max(1, attacks.length) * ATTACK_ROW_FLOATS);
  const keys: string[] = [];
  const entities = new Float32Array(Math.max(attacks.length, 1) * 7);
  const handles = new Float64Array(Math.max(attacks.length, 1));
  attacks.forEach((a, i) => {
    const row = a.row ?? i;
    const at = i * ATTACK_ROW_FLOATS;
    rows.set([row, a.start, a.end, a.x ?? 0, a.z ?? 0, a.yaw ?? 0, a.reach ?? 0, a.shape ?? 0], at);
    keys.push(a.key);
    entities.set([row + 1, a.x ?? 0, 0.5, a.z ?? 0, 0, 1, 0], row * 7);
    handles[row] = 2 ** 32 + row + 1;
  });
  const g = new Float32Array(Math.max(1, ground.length) * TELEGRAPH_ROW_FLOATS);
  const gKeys: string[] = [];
  ground.forEach((r, i) => {
    g.set(r.slice(0, 5) as number[], i * TELEGRAPH_ROW_FLOATS);
    gKeys.push(r[5]);
  });
  return {
    tick,
    alpha,
    entities,
    entityHandles: handles,
    telegraphs: g,
    telegraphCount: ground.length,
    telegraphKeys: gKeys,
    attackRows: rows,
    attackKeys: keys,
    attackCount: attacks.length,
  };
}

type Decals = ReturnType<typeof createTelegraphDecals>;

const attr = (d: Decals, shape: number, name: string): Float32Array =>
  (d.meshes[shape]!.geometry.getAttribute(name) as BufferAttribute).array as Float32Array;
const params = (d: Decals, shape: number, i = 0) =>
  Array.from(attr(d, shape, "aParams").subarray(i * 4, i * 4 + 4));
const fx = (d: Decals, shape: number, i = 0) =>
  Array.from(attr(d, shape, "aFx").subarray(i * 4, i * 4 + 4));
const matrix = (d: Decals, shape: number, i = 0) =>
  Array.from((d.meshes[shape]!.instanceMatrix.array as Float32Array).subarray(i * 16, i * 16 + 16));
const colour = (d: Decals, shape: number, i = 0) =>
  Array.from(
    ((d.meshes[shape] as InstancedMesh).instanceColor!.array as Float32Array).subarray(
      i * 3,
      i * 3 + 3,
    ),
  );
const counts = (d: Decals) => d.meshes.map((m) => m.count);

describe("telegraph fill follows the wind-up's ticks (R-30.2)", () => {
  const cases: readonly [string, number][] = [
    ["tlg_melee_slam", CIRCLE],
    ["tlg_melee_arc", CONE],
    ["tlg_ranged_aim", LINE],
    ["rb_seedpack", RING],
  ];
  for (const [key, shape] of cases) {
    it(`${key} fills 0 → 1 over its ticks, with alpha inside a tick, and stays full past the end`, () => {
      const d = createTelegraphDecals();
      const a: Attack = { key, start: 100, end: 160, reach: 4 };
      d.update(frameOf(100, 0, [a]), 0);
      expect(params(d, shape)[0]).toBeCloseTo(0, 6);
      d.update(frameOf(130, 0, [a]), 0);
      expect(params(d, shape)[0]).toBeCloseTo(0.5, 6);
      d.update(frameOf(129, 0.5, [a]), 0);
      expect(params(d, shape)[0]).toBeCloseTo(29.5 / 60, 5);
      d.update(frameOf(159, 0.99, [a]), 0);
      expect(params(d, shape)[0]).toBeCloseTo(59.99 / 60, 4);
      d.dispose();
    });
  }

  it("the same tick fills a short wind-up further than a long one", () => {
    const d = createTelegraphDecals();
    d.update(
      frameOf(110, 0, [
        { key: "tlg_melee_slam", start: 100, end: 121, reach: 3, row: 0 },
        { key: "tlg_melee_slam", start: 100, end: 160, reach: 3, row: 1 },
      ]),
      0,
    );
    expect(params(d, CIRCLE, 0)[0]).toBeCloseTo(10 / 21, 5);
    expect(params(d, CIRCLE, 1)[0]).toBeCloseTo(10 / 60, 5);
    d.dispose();
  });

  it("a row's fill never reads the frame clock: the same frame twice draws the same fill", () => {
    const d = createTelegraphDecals();
    const f = frameOf(120, 0.25, [{ key: "rh_lash", start: 100, end: 160, reach: 9, shape: 1.8 }]);
    d.update(f, 0);
    const first = params(d, LINE);
    d.update(f, 0);
    expect(params(d, LINE)).toEqual(first);
    d.dispose();
  });
});

describe("shapes are drawn from the attack's own geometry (R-30.1, R-30.3)", () => {
  it("R-30.3: a cone's opening is acos of the row's arcCosHalf, and the melee default is the rulebook's half angle", () => {
    const d = createTelegraphDecals();
    d.update(
      frameOf(0, 0, [
        { key: "rb_swipe", start: 0, end: 30, reach: 4.2, shape: 0.5, row: 0 },
        { key: "tlg_melee_arc", start: 0, end: 30, reach: 2, row: 1 },
      ]),
      0,
    );
    expect(params(d, CONE, 0)[2]).toBeCloseTo(Math.acos(0.5), 5);
    expect(params(d, CONE, 1)[2]).toBeCloseTo((TELEGRAPH_MELEE_ARC_HALF_DEG * Math.PI) / 180, 5);
    expect(params(d, CONE, 0)[1]).toBeCloseTo(4.2, 5);
    d.dispose();
  });

  it("a line is its width wide and its length long, along the facing; a circle is its radius", () => {
    const d = createTelegraphDecals();
    d.update(
      frameOf(0, 0, [
        {
          key: "rh_lash",
          start: 0,
          end: 30,
          reach: 9.5,
          shape: 1.8,
          x: 2,
          z: 3,
          yaw: Math.PI / 2,
          row: 0,
        },
        { key: "tlg_ranged_aim", start: 0, end: 30, reach: 7, x: 0, z: 0, row: 1 },
        { key: "tlg_detonate_bloom", start: 0, end: 30, reach: 3.5, x: -4, z: 6, row: 2 },
      ]),
      0,
    );
    const lashM = matrix(d, LINE, 0);
    // M = Ry(yaw) · S(width, 1, length): +Z local points along (sin yaw, cos yaw) = +X at 90°.
    expect(lashM[0]).toBeCloseTo(0, 5);
    expect(lashM[2]).toBeCloseTo(-1.8, 5);
    expect(lashM[8]).toBeCloseTo(9.5, 5);
    expect(lashM[10]).toBeCloseTo(0, 5);
    expect([lashM[12], lashM[14]]).toEqual([2, 3]);
    expect(matrix(d, LINE, 1)[0]).toBeCloseTo(TELEGRAPH_AIM_WIDTH_M, 5);
    expect(matrix(d, LINE, 1)[10]).toBeCloseTo(7, 5);
    const bloom = matrix(d, CIRCLE, 0);
    expect(bloom[0]).toBeCloseTo(3.5, 5);
    expect(bloom[10]).toBeCloseTo(3.5, 5);
    expect([bloom[12], bloom[14]]).toEqual([-4, 6]);
    d.dispose();
  });

  it("a ring keeps the rulebook's inner fraction; the transition ring takes its default radius", () => {
    const d = createTelegraphDecals();
    d.update(frameOf(0, 0, [{ key: "boss_phase_transition", start: 0, end: 60 }]), 0);
    expect(params(d, RING)[2]).toBeCloseTo(TELEGRAPH_RING_INNER_FRAC, 6);
    expect(params(d, RING)[1]).toBeCloseTo(
      TELEGRAPH_STYLES["boss_phase_transition"]!.defaultReachM,
      6,
    );
    d.dispose();
  });

  it("sits at the attacker's height and the ground rows at the surface, with keys or the ground ring by default", () => {
    const d = createTelegraphDecals();
    const f = frameOf(
      10,
      0,
      [{ key: "tlg_melee_slam", start: 0, end: 30, reach: 2 }],
      [[6, -4, 5, 0, 60, "slam_zone"]],
    );
    d.update(f, 0.05);
    const ys = [matrix(d, CIRCLE, 0)[13], matrix(d, CIRCLE, 1)[13]].sort();
    expect(ys[0]).toBeCloseTo(0.05, 5);
    expect(ys[1]).toBeCloseTo(0.55, 5);
    d.dispose();
    // A producer without keys draws its ground rows as the boss ground ring.
    const bare = createTelegraphDecals();
    const noKeys: TelegraphFrame = { ...f };
    delete noKeys.telegraphKeys;
    delete noKeys.attackRows;
    delete noKeys.attackKeys;
    bare.update(noKeys, 0);
    expect(counts(bare)).toEqual([1, 0, 0, 0]);
    bare.dispose();
  });

  it("draws nothing for an unknown key, and none for a key whose entry only drives the tell (rb_slam)", () => {
    const d = createTelegraphDecals();
    d.update(
      frameOf(0, 0, [
        { key: "no_such_attack", start: 0, end: 30, row: 0 },
        { key: "rb_slam", start: 0, end: 30, row: 1 },
      ]),
      0,
    );
    expect(counts(d)).toEqual([0, 0, 0, 0]);
    expect(d.live).toBe(0);
    d.dispose();
  });
});

describe("severity colours (R-30.4)", () => {
  const cases: readonly [string, TelegraphSeverity][] = [
    ["tlg_melee_arc", "ordinary"],
    ["rh_cleave", "heavy"],
    ["tlg_detonate_bloom", "unavoidable"],
  ];
  for (const [key, severity] of cases) {
    it(`R-30.4: ${key} is ${severity}`, () => {
      const d = createTelegraphDecals();
      d.update(frameOf(0, 0, [{ key, start: 0, end: 30, reach: 3 }]), 0);
      const shape = d.meshes.findIndex((m) => m.count === 1);
      const expected = new Color(TELEGRAPH_COLOURS[severity]);
      const got = colour(d, shape);
      expect(got.map((v) => +v.toFixed(5))).toEqual(
        [expected.r, expected.g, expected.b].map((v) => +v.toFixed(5)),
      );
      d.dispose();
    });
  }

  it("the three tokens are distinct", () => {
    const hexes = new Set(Object.values(TELEGRAPH_COLOURS));
    expect(hexes.size).toBe(3);
  });
});

describe("the eruption burst and the cancel fade (R-30.2)", () => {
  const a: Attack = { key: "tlg_melee_slam", start: 100, end: 120, reach: 3 };

  it("a row that ends at its end tick plays the burst for TELEGRAPH_BURST_TICKS, then frees the decal", () => {
    const d = createTelegraphDecals();
    d.update(frameOf(119, 0, [a]), 0);
    expect(fx(d, CIRCLE)[1]).toBe(-1);
    d.update(frameOf(120, 0, []), 0);
    expect(d.live).toBe(1);
    expect(params(d, CIRCLE)[0]).toBe(1);
    expect(fx(d, CIRCLE)[1]).toBeCloseTo(0, 6);
    d.update(frameOf(120 + TELEGRAPH_BURST_TICKS / 2, 0, []), 0);
    expect(fx(d, CIRCLE)[1]).toBeCloseTo(0.5, 5);
    d.update(frameOf(120 + TELEGRAPH_BURST_TICKS, 0, []), 0);
    expect(d.live).toBe(0);
    expect(counts(d)).toEqual([0, 0, 0, 0]);
    d.dispose();
  });

  it("a row cut short (stagger, death) fades with no burst, over TELEGRAPH_CANCEL_FADE_TICKS", () => {
    const d = createTelegraphDecals();
    d.update(frameOf(105, 0, [a]), 0);
    d.update(frameOf(106, 0, []), 0);
    expect(fx(d, CIRCLE)[1]).toBe(-1);
    expect(fx(d, CIRCLE)[2]).toBeCloseTo(1, 6);
    d.update(frameOf(106 + TELEGRAPH_CANCEL_FADE_TICKS / 2, 0, []), 0);
    expect(fx(d, CIRCLE)[2]).toBeCloseTo(0.5, 5);
    d.update(frameOf(106 + TELEGRAPH_CANCEL_FADE_TICKS, 0, []), 0);
    expect(d.live).toBe(0);
    d.dispose();
  });

  it("the rim pulses on the tick and repeats every period", () => {
    const d = createTelegraphDecals();
    const long: Attack = { key: "tlg_melee_slam", start: 0, end: 1000, reach: 3 };
    const seen = new Set<number>();
    for (let t = 0; t < 24; t += 1) {
      d.update(frameOf(t, 0, [long]), 0);
      seen.add(+fx(d, CIRCLE)[0]!.toFixed(4));
    }
    expect(seen.size).toBeGreaterThan(8);
    d.update(frameOf(5, 0, [long]), 0);
    const at5 = fx(d, CIRCLE)[0];
    d.update(frameOf(29, 0, [long]), 0);
    expect(fx(d, CIRCLE)[0]).toBeCloseTo(at5!, 5);
    d.dispose();
  });
});

describe("the decal pool (R-30.5)", () => {
  it("R-30.5: draws every row up to the cap with no eviction; at the cap the oldest is dropped, and nothing exceeds the cap", () => {
    const d = createTelegraphDecals();
    const wave = (start: number): Attack[] =>
      Array.from({ length: TELEGRAPH_ATTACK_ROWS_MAX }, (_, i) => ({
        key: "tlg_melee_slam",
        start,
        end: start + 600,
        reach: 2,
        x: i,
        row: i,
      }));
    const ground = Array.from({ length: 32 }, (_, i) => [i, 0, 3, 0, 900, "slam_zone"] as const);
    d.update(frameOf(10, 0, wave(10), ground), 0);
    expect(d.live).toBe(TELEGRAPH_DECAL_CAP);
    expect(d.evicted).toBe(0);
    expect(counts(d)[CIRCLE]).toBe(TELEGRAPH_DECAL_CAP);
    // A second wave arrives while the first still stands: it takes the oldest decals.
    d.update(frameOf(20, 0, wave(20), ground), 0);
    expect(d.live).toBeLessThanOrEqual(TELEGRAPH_DECAL_CAP);
    expect(d.evicted).toBeGreaterThan(0);
    expect(counts(d)[CIRCLE]).toBeLessThanOrEqual(TELEGRAPH_DECAL_CAP);
    d.dispose();
  });

  it("allocate, release everything, assert zero live and every mesh empty", () => {
    const d = createTelegraphDecals();
    const rows = Array.from({ length: 24 }, (_, i) => ({
      key: TELEGRAPH_KEYS[i % 4 === 0 ? 4 : i % 4]!,
      start: 0,
      end: 40,
      reach: 3,
      row: i,
    }));
    d.update(frameOf(10, 0, rows), 0);
    expect(d.live).toBeGreaterThan(0);
    d.update(frameOf(40, 0, []), 0);
    d.update(frameOf(40 + TELEGRAPH_BURST_TICKS + 1, 0, []), 0);
    expect(d.live).toBe(0);
    expect(counts(d)).toEqual([0, 0, 0, 0]);
    expect(d.meshes.every((m) => !m.visible)).toBe(true);
    d.dispose();
  });

  it("update allocates nothing per frame with the pool full", () => {
    const d = createTelegraphDecals();
    const rows = Array.from({ length: 32 }, (_, i) => ({
      key: ["tlg_melee_slam", "tlg_melee_arc", "tlg_ranged_aim", "rb_seedpack"][i % 4]!,
      start: 0,
      end: 5000,
      reach: 3,
      row: i,
    }));
    const frames = [0, 1, 2, 3].map((t) => frameOf(t * 5, 0.25, rows));
    let i = 0;
    const bytes = minAllocatedBytesPerCall(() => {
      d.update(frames[i & 3]!, 0);
      i += 1;
    }, 1000);
    // Revert check: allocating a literal per row would add 32 times its size.
    expect(bytes).toBeLessThan(600);
    d.dispose();
  });
});

describe("the attacker's tell (R-30.6)", () => {
  it("R-30.6: visits each attacker with its fill fraction and ignores a row without a registry entry", () => {
    const seen: [number, number][] = [];
    const f = frameOf(130, 0, [
      { key: "tlg_melee_arc", start: 100, end: 160, row: 0 },
      { key: "no_such_attack", start: 100, end: 160, row: 1 },
      { key: "rh_cleave", start: 120, end: 130, row: 2 },
    ]);
    forEachAttackTell(f, (h, fr) => seen.push([h, fr]));
    expect(seen).toEqual([
      [f.entityHandles[0], 0.5],
      [f.entityHandles[2], 1],
    ]);
    expect(attackTellOf(f, f.entityHandles[0]!)).toBe(0.5);
    expect(attackTellOf(f, f.entityHandles[1]!)).toBe(0);
    expect(attackTellOf(f, 12345)).toBe(0);
  });
});

describe("the registry covers the content (R-30.3)", () => {
  it("has an entry for every enemy telegraphStyle", () => {
    for (const def of ENEMY_DEFS) {
      if (def.attack === null) continue;
      const key = def.presentation.telegraphStyle;
      expect(key, `${def.id} has a telegraphStyle`).toBeDefined();
      expect(TELEGRAPH_STYLES[key!], `${def.id} → ${key}`).toBeDefined();
    }
  });

  it("has an entry for every move of every phase of every boss, and each boss's telegraphStyle", () => {
    for (const def of BOSS_DEFS) {
      expect(TELEGRAPH_STYLES[def.telegraphStyle], `${def.id} telegraphStyle`).toBeDefined();
      for (const phase of def.phases) {
        for (const move of phase.moves) {
          expect(TELEGRAPH_STYLES[move.id], `${def.id} ${move.id}`).toBeDefined();
        }
      }
    }
  });

  it("has an entry for every key the publisher writes", () => {
    for (const key of ["boss_phase_transition", "slam_zone", "starfall"]) {
      expect(TELEGRAPH_STYLES[key], key).toBeDefined();
    }
  });

  it("names every shape and severity, so each has a mesh and a colour", () => {
    const shapes = new Set(Object.values(TELEGRAPH_STYLES).map((s) => s.shape));
    expect([...shapes].sort()).toEqual(["circle", "cone", "line", "ring"]);
    const severities = new Set(Object.values(TELEGRAPH_STYLES).map((s) => s.severity));
    expect([...severities].sort()).toEqual(["heavy", "ordinary", "unavoidable"]);
    for (const style of Object.values(TELEGRAPH_STYLES)) {
      expect(TELEGRAPH_COLOURS[style.severity]).toBeDefined();
    }
  });

  it("row layout offsets are distinct and inside the row", () => {
    const offsets = Object.values(ATTACK_ROW);
    expect(new Set(offsets).size).toBe(offsets.length);
    expect(Math.max(...offsets)).toBe(ATTACK_ROW_FLOATS - 1);
  });
});
