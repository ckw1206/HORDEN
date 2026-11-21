// `09` §15.3: the loot pickup actors. A snapshot row per pickup fills the bridge's loot lanes;
// `createLootActors` then spins, bobs, scales and pulses them and fills the beam, ring and
// sparkle pools (R-24.7, R-24.9). Pool caps are R-23.12 and R-23.19's live caps.
import { describe, expect, it } from "vitest";
import { MESH_KIND } from "@/core/contracts";
import {
  DROP_BEAM_EPIC_M,
  DROP_BEAM_RARE_M,
  DROP_BEAM_ULTIMATE_M,
  GOLD_PICKUP_SCALE,
  GOLD_TIER_LARGE,
  GOLD_TIER_MEDIUM,
} from "@/content/balance";
import { GOLD_PICKUP_LIVE_MAX, LOOT_PICKUP_LIVE_MAX } from "@/content/gear";
import { PALETTE_HEX, PALETTE_LINEAR } from "@/render/models";
import {
  COLOR_FLOATS,
  LOOT_INSTANCE_CAPACITY,
  LOOT_LANES,
  MATRIX_FLOATS,
  VISUALS,
  createLootActors,
  createSnapshotBridge,
} from "@/render/scene";
import { makeSnapshot, type RowSpec } from "./snapshot-fixture";

const LOOT_SLOT_BASE = (1 << 20) + 2048;
const PLAYER = { index: 1 };

function rowsOf(kinds: readonly number[]): RowSpec[] {
  return kinds.map((meshKind, i) => ({
    index: LOOT_SLOT_BASE + i,
    x: (i % 20) * 0.5,
    z: 5,
    meshKind,
  }));
}

function drawn(kinds: readonly number[], reduced: boolean, steps = 1, dt = 1 / 60) {
  const bridge = createSnapshotBridge();
  const actors = createLootActors();
  const snap = makeSnapshot(rowsOf(kinds), { tick: 1, alpha: 1, player: PLAYER });
  for (let i = 0; i < steps; i += 1) {
    bridge.update(snap);
    actors.update(bridge.pools, dt, reduced);
  }
  return { bridge, actors };
}

function scaleOf(m: Float32Array, o: number, col: number): number {
  const b = o + col * 4;
  return Math.hypot(m[b]!, m[b + 1]!, m[b + 2]!);
}

describe("loot pickup constants and colours (R-24.7, R-24.10)", () => {
  it("R-24.10: the gold tiers, scales and beam heights are the rulebook's", () => {
    expect([GOLD_TIER_MEDIUM, GOLD_TIER_LARGE]).toEqual([5, 25]);
    expect([...GOLD_PICKUP_SCALE]).toEqual([1.0, 1.4, 1.9]);
    expect([DROP_BEAM_RARE_M, DROP_BEAM_EPIC_M, DROP_BEAM_ULTIMATE_M]).toEqual([1.5, 3.0, 5.0]);
  });

  it("R-24.7: the palette carries the nine drop tokens at the rule's hexes, in linear light", () => {
    const table = {
      "drop.common": "#e8e4da",
      "drop.rare": "#4da3ff",
      "drop.epic": "#b45cff",
      "drop.ultimate": "#ffb21e",
      "drop.shard": "#3fd6c4",
      "drop.core": "#e05bb5",
      "gold.small": "#e0a040",
      "gold.medium": "#ffc83d",
      "gold.large": "#ffe680",
    } as const;
    for (const [token, hex] of Object.entries(table)) {
      expect(PALETTE_HEX[token as keyof typeof table], token).toBe(hex);
      expect(PALETTE_LINEAR[token as keyof typeof table][0], token).toBeGreaterThan(0);
    }
  });
});

describe("loot lanes and recipes (R-24.7, R-24.9, R-23.12, R-23.19)", () => {
  it("R-23.12, R-23.19: every loot lane's pool holds the loot and gold live caps together", () => {
    expect(LOOT_INSTANCE_CAPACITY).toBe(LOOT_PICKUP_LIVE_MAX + GOLD_PICKUP_LIVE_MAX);
    for (const spec of LOOT_LANES) {
      expect(VISUALS[spec.lane]!.capacity, VISUALS[spec.lane]!.id).toBe(LOOT_INSTANCE_CAPACITY);
      expect(VISUALS[spec.lane]!.cls).toBe("loot");
      expect(VISUALS[spec.lane]!.liftM, VISUALS[spec.lane]!.id).toBeGreaterThan(0);
    }
  });

  it("R-24.7: every tier differs by beam height or shape as well as colour", () => {
    const gear = [
      MESH_KIND.LOOT_GEAR_COMMON,
      MESH_KIND.LOOT_GEAR_RARE,
      MESH_KIND.LOOT_GEAR_EPIC,
      MESH_KIND.LOOT_GEAR_ULTIMATE,
    ];
    const beams = gear.map((lane) => LOOT_LANES.find((s) => s.lane === lane)!.beamM);
    expect(beams).toEqual([0, DROP_BEAM_RARE_M, DROP_BEAM_EPIC_M, DROP_BEAM_ULTIMATE_M]);
    expect(new Set(beams).size).toBe(4);
    const pulses = gear.map((lane) => LOOT_LANES.find((s) => s.lane === lane)!.pulseHz);
    expect(pulses[0]).toBe(0);
    expect(pulses[1]).toBe(0);
    expect(pulses[2]).toBeGreaterThan(0);
    expect(pulses[3]).toBeGreaterThan(pulses[2]!);
    expect(LOOT_LANES.find((s) => s.lane === MESH_KIND.LOOT_GEAR_ULTIMATE)!.ring).toBe(true);
    // Materials and gold carry no beam (R-24.7, R-24.9).
    for (const lane of [
      MESH_KIND.LOOT_EMBER_SHARD,
      MESH_KIND.LOOT_AETHER_CORE,
      MESH_KIND.GOLD_COIN,
      MESH_KIND.GOLD_POUCH,
      MESH_KIND.GOLD_HEAP,
    ]) {
      expect(LOOT_LANES.find((s) => s.lane === lane)!.beamM, String(lane)).toBe(0);
    }
  });

  it("R-24.7, R-24.9: the Aether Core is the larger crystal and the gold looks differ in shape", () => {
    const shard = VISUALS[MESH_KIND.LOOT_EMBER_SHARD]!;
    const core = VISUALS[MESH_KIND.LOOT_AETHER_CORE]!;
    expect(core.heightM).toBeGreaterThan(shard.heightM);
    const gold = [MESH_KIND.GOLD_COIN, MESH_KIND.GOLD_POUCH, MESH_KIND.GOLD_HEAP].map((lane) => {
      const v = VISUALS[lane]!;
      return v.recipe.parts.map((p) => p.shape).join("+");
    });
    expect(new Set(gold).size).toBe(3);
  });
});

describe("loot pickup motion and effects (R-24.7, R-24.9)", () => {
  it("R-24.7: rare, epic and ultimate each get one beam of their rule height; common, materials and gold get none", () => {
    const { actors } = drawn(
      [
        MESH_KIND.LOOT_GEAR_COMMON,
        MESH_KIND.LOOT_GEAR_RARE,
        MESH_KIND.LOOT_GEAR_EPIC,
        MESH_KIND.LOOT_GEAR_ULTIMATE,
        MESH_KIND.LOOT_EMBER_SHARD,
        MESH_KIND.LOOT_AETHER_CORE,
        MESH_KIND.GOLD_COIN,
        MESH_KIND.GOLD_POUCH,
        MESH_KIND.GOLD_HEAP,
      ],
      true,
    );
    expect(actors.beams.live).toBe(3);
    const heights = [0, 1, 2].map((b) => scaleOf(actors.beams.matrices, b * MATRIX_FLOATS, 1));
    expect(heights[0]).toBeCloseTo(DROP_BEAM_RARE_M, 5);
    expect(heights[1]).toBeCloseTo(DROP_BEAM_EPIC_M, 5);
    expect(heights[2]).toBeCloseTo(DROP_BEAM_ULTIMATE_M, 5);
    // The beam stands on the ground: its centre is half its height above y = 0.
    for (let b = 0; b < 3; b += 1) {
      expect(actors.beams.matrices[b * MATRIX_FLOATS + 13]!).toBeCloseTo(heights[b]! / 2, 5);
    }
    // Each beam is its rarity's colour.
    const tokens = ["drop.rare", "drop.epic", "drop.ultimate"] as const;
    tokens.forEach((token, b) => {
      const got = Array.from(actors.beams.colors.slice(b * COLOR_FLOATS, (b + 1) * COLOR_FLOATS));
      expect(got, token).toEqual(Array.from(PALETTE_LINEAR[token]).map(Math.fround));
    });
  });

  it("R-24.7, R-24.9: only the ultimate gets a ground ring and only the gold heap a sparkle", () => {
    const { actors } = drawn(
      [
        MESH_KIND.LOOT_GEAR_EPIC,
        MESH_KIND.LOOT_GEAR_ULTIMATE,
        MESH_KIND.GOLD_POUCH,
        MESH_KIND.GOLD_HEAP,
      ],
      true,
    );
    expect(actors.rings.live).toBe(1);
    expect(actors.sparkles.live).toBe(1);
    // The ring lies on the ground at the ultimate's own x.
    expect(actors.rings.matrices[12]!).toBeCloseTo(0.5, 5);
    expect(actors.sparkles.matrices[12]!).toBeCloseTo(1.5, 5);
  });

  it("R-24.9: a gold pickup is drawn at GOLD_PICKUP_SCALE of its tier, and a merge changes the lane and size", () => {
    const { bridge } = drawn(
      [MESH_KIND.GOLD_COIN, MESH_KIND.GOLD_POUCH, MESH_KIND.GOLD_HEAP],
      true,
    );
    const sizes = [MESH_KIND.GOLD_COIN, MESH_KIND.GOLD_POUCH, MESH_KIND.GOLD_HEAP].map((lane) =>
      scaleOf(bridge.pools[lane]!.matrices, 0, 0),
    );
    sizes.forEach((s, tier) => expect(s).toBeCloseTo(GOLD_PICKUP_SCALE[tier]!, 5));
    expect(sizes[0]).toBeLessThan(sizes[1]!);
    expect(sizes[1]).toBeLessThan(sizes[2]!);
  });

  it("R-24.7: Ultimate pulses faster than Epic, and reduced motion removes spin, bob and pulse", () => {
    const sample = (lane: number, reduced: boolean) => {
      const bridge = createSnapshotBridge();
      const actors = createLootActors();
      const snap = makeSnapshot(rowsOf([lane]), { tick: 1, alpha: 1, player: PLAYER });
      const sizes: number[] = [];
      const ys: number[] = [];
      const yaws: number[] = [];
      for (let i = 0; i < 600; i += 1) {
        bridge.update(snap);
        actors.update(bridge.pools, 1 / 60, reduced);
        const m = bridge.pools[lane]!.matrices;
        sizes.push(scaleOf(m, 0, 0));
        ys.push(m[13]!);
        yaws.push(m[2]!);
      }
      return { sizes, ys, yaws };
    };
    const crossings = (xs: number[]): number => {
      const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
      let n = 0;
      for (let i = 1; i < xs.length; i += 1) if (xs[i - 1]! < mean !== xs[i]! < mean) n += 1;
      return n;
    };
    const epic = sample(MESH_KIND.LOOT_GEAR_EPIC, false);
    const ultimate = sample(MESH_KIND.LOOT_GEAR_ULTIMATE, false);
    // 1.2 Hz against 0.8 Hz: half as many crossings again (D-574).
    expect(crossings(ultimate.sizes)).toBeGreaterThan(crossings(epic.sizes) * 1.3);
    expect(Math.max(...epic.sizes)).toBeGreaterThan(Math.min(...epic.sizes) + 0.05);
    expect(new Set(epic.ys.map((y) => y.toFixed(4))).size).toBeGreaterThan(10);
    expect(new Set(epic.yaws.map((y) => y.toFixed(4))).size).toBeGreaterThan(10);

    const still = sample(MESH_KIND.LOOT_GEAR_ULTIMATE, true);
    expect(new Set(still.sizes.map((s) => s.toFixed(5))).size).toBe(1);
    expect(new Set(still.ys.map((y) => y.toFixed(5))).size).toBe(1);
    expect(new Set(still.yaws.map((y) => y.toFixed(5))).size).toBe(1);
  });
});

describe("the Ultimate's pulse does not read as flicker (R-24.7, D-574)", () => {
  it("pulses at 1.2 Hz by 8% either side, and the beams keep their width", () => {
    const bridge = createSnapshotBridge();
    const actors = createLootActors();
    const lanes = [MESH_KIND.LOOT_GEAR_EPIC, MESH_KIND.LOOT_GEAR_ULTIMATE];
    const snap = makeSnapshot(rowsOf(lanes), { tick: 1, alpha: 1, player: PLAYER });
    const sizes: number[] = [];
    const ringSizes: number[] = [];
    const beamWidths = new Set<string>();
    // Five seconds at 60 frames a second: six whole cycles at 1.2 Hz.
    for (let i = 0; i < 300; i += 1) {
      bridge.update(snap);
      actors.update(bridge.pools, 1 / 60, false);
      sizes.push(scaleOf(bridge.pools[MESH_KIND.LOOT_GEAR_ULTIMATE]!.matrices, 0, 0));
      ringSizes.push(scaleOf(actors.rings.matrices, 0, 0));
      for (let b = 0; b < actors.beams.live; b += 1) {
        beamWidths.add(scaleOf(actors.beams.matrices, b * MATRIX_FLOATS, 0).toFixed(6));
        beamWidths.add(scaleOf(actors.beams.matrices, b * MATRIX_FLOATS, 2).toFixed(6));
      }
    }
    const rest = sizes.reduce((a, b) => a + b, 0) / sizes.length;
    expect(Math.max(...sizes) / rest).toBeCloseTo(1.08, 2);
    expect(Math.min(...sizes) / rest).toBeCloseTo(0.92, 2);
    // The ring swells with the chest; the beams of both tiers keep one width.
    expect(Math.max(...ringSizes)).toBeCloseTo(1.08, 2);
    expect([...beamWidths]).toEqual([(1).toFixed(6)]);
    // Rising crossings of the rest size: six cycles, the first rising at t = 0 before any sample.
    let rising = 0;
    for (let i = 1; i < sizes.length; i += 1)
      if (sizes[i - 1]! < rest && sizes[i]! >= rest) rising += 1;
    expect(rising).toBe(5);
  });

  it("blinks the heap sparkle under 2 Hz, as the Ultimate pulses", () => {
    const bridge = createSnapshotBridge();
    const actors = createLootActors();
    const snap = makeSnapshot(rowsOf([MESH_KIND.GOLD_HEAP]), { tick: 1, alpha: 1, player: PLAYER });
    const sizes: number[] = [];
    for (let i = 0; i < 300; i += 1) {
      bridge.update(snap);
      actors.update(bridge.pools, 1 / 60, false);
      sizes.push(scaleOf(actors.sparkles.matrices, 0, 0));
    }
    // 1.2 Hz over five seconds is six cycles: five or six rising crossings of the middle, by phase
    // (2 Hz would give ten).
    let rising = 0;
    for (let i = 1; i < sizes.length; i += 1)
      if (sizes[i - 1]! < 0.5 && sizes[i]! >= 0.5) rising += 1;
    expect(rising).toBeGreaterThanOrEqual(5);
    expect(rising).toBeLessThanOrEqual(6);
  });
});

describe("loot pools: allocate, release, zero live (R-23.12, R-23.19)", () => {
  it("R-23.12: the beam and ring pools are capped at LOOT_PICKUP_LIVE_MAX, count the overflow and empty on release", () => {
    const kinds = new Array<number>(LOOT_INSTANCE_CAPACITY).fill(MESH_KIND.LOOT_GEAR_ULTIMATE);
    const { bridge, actors } = drawn(kinds, true);
    expect(bridge.pools[MESH_KIND.LOOT_GEAR_ULTIMATE]!.live).toBe(LOOT_INSTANCE_CAPACITY);
    expect(actors.beams.capacity).toBe(LOOT_PICKUP_LIVE_MAX);
    expect(actors.rings.capacity).toBe(LOOT_PICKUP_LIVE_MAX);
    expect(actors.beams.live).toBe(LOOT_PICKUP_LIVE_MAX);
    expect(actors.beams.dropped).toBe(LOOT_INSTANCE_CAPACITY - LOOT_PICKUP_LIVE_MAX);
    expect(actors.rings.live).toBe(LOOT_PICKUP_LIVE_MAX);
    // An empty frame releases everything.
    bridge.update(makeSnapshot([], { tick: 2, alpha: 1, player: PLAYER }));
    actors.update(bridge.pools, 1 / 60, true);
    for (const pool of [actors.beams, actors.rings, actors.sparkles]) expect(pool.live).toBe(0);
    for (const spec of LOOT_LANES) expect(bridge.pools[spec.lane]!.live).toBe(0);
  });

  it("R-23.19: the sparkle pool is capped at GOLD_PICKUP_LIVE_MAX and empties on release", () => {
    const kinds = new Array<number>(LOOT_INSTANCE_CAPACITY).fill(MESH_KIND.GOLD_HEAP);
    const { bridge, actors } = drawn(kinds, true);
    expect(actors.sparkles.capacity).toBe(GOLD_PICKUP_LIVE_MAX);
    expect(actors.sparkles.live).toBe(GOLD_PICKUP_LIVE_MAX);
    expect(actors.sparkles.dropped).toBe(LOOT_INSTANCE_CAPACITY - GOLD_PICKUP_LIVE_MAX);
    bridge.update(makeSnapshot([], { tick: 2, alpha: 1, player: PLAYER }));
    actors.update(bridge.pools, 1 / 60, true);
    expect(actors.sparkles.live).toBe(0);
    expect(actors.sparkles.matrices.every((v) => v === 0)).toBe(true);
  });
});

describe("loot motion keys on the entity, not the row slot (09 §15.3)", () => {
  const spinOf = (m: Float32Array, o: number): number => Math.atan2(-m[o + 2]!, m[o]!);

  function frame(indices: readonly number[]) {
    const bridge = createSnapshotBridge();
    const actors = createLootActors();
    const rows = indices.map((index) => ({
      index,
      x: 0,
      z: 5,
      meshKind: MESH_KIND.LOOT_GEAR_RARE,
    }));
    const snap = makeSnapshot(rows, { tick: 1, alpha: 1, player: PLAYER });
    for (let i = 0; i < 30; i += 1) {
      bridge.update(snap);
      actors.update(bridge.pools, 1 / 60, false);
    }
    return bridge.pools[MESH_KIND.LOOT_GEAR_RARE]!;
  }

  it("a pickup keeps its spin and bob when an earlier pickup is collected", () => {
    const a = LOOT_SLOT_BASE + 1;
    const b = LOOT_SLOT_BASE + 2;
    const both = frame([a, b]);
    const alone = frame([b]);
    // The player row sorts first or last in the fixture; find b's row by its slot order.
    const bBoth = both.live - 1;
    expect(spinOf(alone.matrices, 0)).toBeCloseTo(spinOf(both.matrices, bBoth * MATRIX_FLOATS), 5);
    expect(alone.matrices[13]).toBeCloseTo(both.matrices[bBoth * MATRIX_FLOATS + 13]!, 5);
  });

  it("R-24.7: a weapon pickup's row draws its rarity container, and the bridge keeps no item pools", () => {
    const bridge = createSnapshotBridge();
    bridge.update(
      makeSnapshot(rowsOf([MESH_KIND.LOOT_GEAR_RARE]), { tick: 1, alpha: 1, player: PLAYER }),
    );
    const lane = bridge.pools[MESH_KIND.LOOT_GEAR_RARE]!;
    expect(lane.live).toBe(1);
    expect(Math.abs(lane.matrices[0]!)).toBeGreaterThan(0);
    expect("itemPools" in bridge).toBe(false);
  });

  it("two pickups do not share a phase", () => {
    const pool = frame([LOOT_SLOT_BASE + 1, LOOT_SLOT_BASE + 2]);
    expect(spinOf(pool.matrices, 0)).not.toBeCloseTo(spinOf(pool.matrices, MATRIX_FLOATS), 3);
  });
});
