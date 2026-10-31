/**
 * `sim/combat/targeting` tests (task 23, `R-5.6`/`R-5.7`). Every test name
 * contains the `R-*` it asserts.
 *
 * **Constructed ties (brief requirement 1).** For each strategy with a
 * "lowest id" tie-break the candidates are made *exactly equal* on the
 * strategy's key and inserted in **descending** id order, so a tie-break that
 * returned the last-written (highest-id) candidate would fail. The tied values
 * are pasted in each test's comment.
 *
 * **Both directions (brief requirement 2).** To prove the tie-break is not a
 * blanket "always return the lowest id", each strategy also has a case where a
 * *higher*-id candidate wins on merit (closer / weaker / stronger / in-cone).
 */
import { describe, expect, it } from "vitest";
import { allocHandle, idx, type EntityHandle } from "@/core/ecs";
import { createRngStreams } from "@/core/rng";
import { SpatialHashGrid, createCandidateBuffer } from "@/sim/spatial";
import {
  DIRECTIONAL_CONE_DEG,
  RANGE_EPSILON_M,
  buildCandidates,
  createTargetResult,
  selectTargets,
  type TargetFilter,
  type TargetingQuery,
  type TargetingWorld,
} from "@/sim/combat";

const h = (index: number): EntityHandle => allocHandle(index, 0);

/** A candidate as the fixture declares it: id, XZ, faction, HP. */
interface Candidate {
  index: number;
  x: number;
  z: number;
  faction: "enemy" | "player";
  health: number;
}

/**
 * Build a `TargetingWorld` whose grid is populated from `candidates` in the
 * order given (so a test can insert descending id order), with faction/health
 * lookups from the same records.
 */
function makeWorld(candidates: readonly Candidate[]): {
  world: TargetingWorld;
  grid: SpatialHashGrid;
} {
  const grid = new SpatialHashGrid();
  const byIndex = new Map<number, Candidate>();
  for (const c of candidates) {
    grid.insert(h(c.index), c.x, c.z);
    byIndex.set(c.index, c);
  }
  const world: TargetingWorld = {
    grid,
    buffer: createCandidateBuffer(),
    isAlive: () => true,
    matchesFilter: (handle, filter) => byIndex.get(idx(handle))?.faction === filter,
    healthOf: (handle) => byIndex.get(idx(handle))?.health ?? 0,
    hasLineOfSight: () => true,
    losTo: { x: 0, y: 0, z: 0 },
    clampToGround: (x, y, z, out) => {
      out.x = x;
      out.y = y;
      out.z = z;
    },
  };
  return { world, grid };
}

function query(over: Partial<TargetingQuery> = {}): TargetingQuery {
  return {
    origin: { x: 0, y: 0, z: 0 },
    rangeM: 100,
    targetFilter: "enemy" as TargetFilter,
    requireLineOfSight: false,
    strategy: "nearest",
    ...over,
  };
}

const pickIndex = (result: { handle: EntityHandle | null }): number | null =>
  result.handle === null ? null : idx(result.handle);

describe("targeting tie-breaks with constructed ties (R-5.6)", () => {
  it("R-5.6: nearest breaks an exact distance tie to the lowest id (tied at d2=25: ids 9 and 3)", () => {
    // Both at squared distance 25 from the origin; inserted descending (9, 3),
    // so a last-wins tie-break would return 9.
    const { world } = makeWorld([
      { index: 9, x: 3, z: 4, faction: "enemy", health: 10 },
      { index: 3, x: 3, z: 4, faction: "enemy", health: 10 },
    ]);
    const out = selectTargets(
      world,
      query({ strategy: "nearest" }),
      createRngStreams(1).STREAM_COMBAT,
      createTargetResult(),
    );
    expect(pickIndex(out)).toBe(3);
  });

  it("R-5.6: nearest is NOT a blanket lowest-id — a closer higher id wins on merit", () => {
    // id 9 at d2=1 is closer than id 3 at d2=4; the closer candidate must win.
    const { world } = makeWorld([
      { index: 3, x: 2, z: 0, faction: "enemy", health: 10 },
      { index: 9, x: 1, z: 0, faction: "enemy", health: 10 },
    ]);
    const out = selectTargets(
      world,
      query({ strategy: "nearest" }),
      createRngStreams(1).STREAM_COMBAT,
      createTargetResult(),
    );
    expect(pickIndex(out)).toBe(9);
  });

  it("R-5.6: lowest_health breaks an exact HP tie to the lowest id (tied at HP=50: ids 9 and 3)", () => {
    const { world } = makeWorld([
      { index: 9, x: 1, z: 0, faction: "enemy", health: 50 },
      { index: 3, x: 2, z: 0, faction: "enemy", health: 50 },
    ]);
    const out = selectTargets(
      world,
      query({ strategy: "lowest_health" }),
      createRngStreams(1).STREAM_COMBAT,
      createTargetResult(),
    );
    expect(pickIndex(out)).toBe(3);
  });

  it("R-5.6: lowest_health is NOT a blanket lowest-id — a weaker higher id wins on merit", () => {
    // id 9 at HP=10 is weaker than id 3 at HP=50.
    const { world } = makeWorld([
      { index: 3, x: 1, z: 0, faction: "enemy", health: 50 },
      { index: 9, x: 2, z: 0, faction: "enemy", health: 10 },
    ]);
    const out = selectTargets(
      world,
      query({ strategy: "lowest_health" }),
      createRngStreams(1).STREAM_COMBAT,
      createTargetResult(),
    );
    expect(pickIndex(out)).toBe(9);
  });

  it("R-5.6: highest_health breaks an exact HP tie to the lowest id (tied at HP=80: ids 9 and 3)", () => {
    const { world } = makeWorld([
      { index: 9, x: 1, z: 0, faction: "enemy", health: 80 },
      { index: 3, x: 2, z: 0, faction: "enemy", health: 80 },
    ]);
    const out = selectTargets(
      world,
      query({ strategy: "highest_health" }),
      createRngStreams(1).STREAM_COMBAT,
      createTargetResult(),
    );
    expect(pickIndex(out)).toBe(3);
  });

  it("R-5.6: highest_health is NOT a blanket lowest-id — a stronger higher id wins on merit", () => {
    const { world } = makeWorld([
      { index: 3, x: 1, z: 0, faction: "enemy", health: 20 },
      { index: 9, x: 2, z: 0, faction: "enemy", health: 90 },
    ]);
    const out = selectTargets(
      world,
      query({ strategy: "highest_health" }),
      createRngStreams(1).STREAM_COMBAT,
      createTargetResult(),
    );
    expect(pickIndex(out)).toBe(9);
  });

  it("R-5.6: directional breaks an exact distance tie within the cone to the lowest id (tied at d2=13: ids 9 and 3)", () => {
    // Aim +X. Both are ~33.7 degrees off-axis (inside the 45-degree half-angle)
    // and at squared distance 13, so they tie on both the cone test and the
    // distance, inserted descending.
    const { world } = makeWorld([
      { index: 9, x: 3, z: 2, faction: "enemy", health: 10 },
      { index: 3, x: 3, z: -2, faction: "enemy", health: 10 },
    ]);
    const out = selectTargets(
      world,
      query({ strategy: "directional", aimDir: { x: 1, y: 0, z: 0 } }),
      createRngStreams(1).STREAM_COMBAT,
      createTargetResult(),
    );
    expect(pickIndex(out)).toBe(3);
  });

  it("R-5.6: directional is NOT a blanket lowest-id — a closer in-cone higher id wins on merit", () => {
    const { world } = makeWorld([
      { index: 3, x: 8, z: 0, faction: "enemy", health: 10 },
      { index: 9, x: 2, z: 0, faction: "enemy", health: 10 },
    ]);
    const out = selectTargets(
      world,
      query({ strategy: "directional", aimDir: { x: 1, y: 0, z: 0 } }),
      createRngStreams(1).STREAM_COMBAT,
      createTargetResult(),
    );
    expect(pickIndex(out)).toBe(9);
  });

  it("R-5.6: directional excludes candidates outside the 45-degree cone (DIRECTIONAL_CONE_DEG)", () => {
    // 60 degrees off-axis is outside the 45-degree half-angle; only the on-axis
    // candidate is eligible. The rulebook value is asserted directly.
    expect(DIRECTIONAL_CONE_DEG).toBe(45);
    const { world } = makeWorld([
      { index: 1, x: 0, z: 4, faction: "enemy", health: 10 }, // 90 deg off +X
      { index: 2, x: 4, z: 0, faction: "enemy", health: 10 }, // on +X
    ]);
    const out = selectTargets(
      world,
      query({ strategy: "directional", aimDir: { x: 1, y: 0, z: 0 } }),
      createRngStreams(1).STREAM_COMBAT,
      createTargetResult(),
    );
    expect(pickIndex(out)).toBe(2);
  });

  it("R-5.6: ground_targeted breaks to the lowest id nearest the centroid (centroid ties ids 9 and 3)", () => {
    // Symmetric about the centroid (0,0): ids 9 and 3 are equidistant from it,
    // inserted descending, so the lowest-index nearest wins.
    const { world } = makeWorld([
      { index: 9, x: 2, z: 0, faction: "enemy", health: 10 },
      { index: 3, x: -2, z: 0, faction: "enemy", health: 10 },
    ]);
    const out = selectTargets(
      world,
      query({ strategy: "ground_targeted" }),
      createRngStreams(1).STREAM_COMBAT,
      createTargetResult(),
    );
    expect(pickIndex(out)).toBe(3);
    // The detonation point is the centroid, not a candidate position.
    expect(out.point.x).toBeCloseTo(0, 12);
    expect(out.point.z).toBeCloseTo(0, 12);
  });

  it("R-5.6: self_centered returns no target id and the caster's own origin as the point", () => {
    const { world } = makeWorld([{ index: 3, x: 5, z: 5, faction: "enemy", health: 10 }]);
    const out = selectTargets(
      world,
      query({ strategy: "self_centered", origin: { x: 7, y: 1, z: -2 } }),
      createRngStreams(1).STREAM_COMBAT,
      createTargetResult(),
    );
    expect(out.handle).toBeNull();
    expect(out.point).toEqual({ x: 7, y: 1, z: -2 });
  });
});

describe("R-5.7: range epsilon and the filter chain", () => {
  it("R-5.7: a candidate just outside range without epsilon is included once RANGE_EPSILON_M is added", () => {
    // Distance 10.02 m against a 10 m range: out by 0.02, inside by the 0.05
    // epsilon. Without the epsilon the candidate would be dropped.
    expect(RANGE_EPSILON_M).toBe(0.05);
    const { world } = makeWorld([{ index: 1, x: 10.02, z: 0, faction: "enemy", health: 10 }]);
    const out = selectTargets(
      world,
      query({ strategy: "nearest", rangeM: 10 }),
      createRngStreams(1).STREAM_COMBAT,
      createTargetResult(),
    );
    expect(pickIndex(out)).toBe(1);
  });

  it("R-5.7: a candidate beyond range+epsilon is excluded", () => {
    const { world } = makeWorld([{ index: 1, x: 10.2, z: 0, faction: "enemy", health: 10 }]);
    const out = selectTargets(
      world,
      query({ strategy: "nearest", rangeM: 10 }),
      createRngStreams(1).STREAM_COMBAT,
      createTargetResult(),
    );
    expect(pickIndex(out)).toBeNull();
  });

  it("R-5.6: the targetFilter drops the wrong faction before selection", () => {
    const { world } = makeWorld([
      { index: 1, x: 1, z: 0, faction: "player", health: 10 },
      { index: 2, x: 2, z: 0, faction: "enemy", health: 10 },
    ]);
    const out = selectTargets(
      world,
      query({ strategy: "nearest", targetFilter: "enemy" }),
      createRngStreams(1).STREAM_COMBAT,
      createTargetResult(),
    );
    expect(pickIndex(out)).toBe(2);
  });

  it("R-5.6: an entity failing isAlive is excluded from candidates", () => {
    const grid = new SpatialHashGrid();
    grid.insert(h(1), 1, 0);
    grid.insert(h(2), 2, 0);
    const world: TargetingWorld = {
      grid,
      buffer: createCandidateBuffer(),
      isAlive: (handle) => idx(handle) !== 1,
      matchesFilter: () => true,
      healthOf: () => 10,
      hasLineOfSight: () => true,
      losTo: { x: 0, y: 0, z: 0 },
      clampToGround: (x, y, z, out) => {
        out.x = x;
        out.y = y;
        out.z = z;
      },
    };
    const out = selectTargets(
      world,
      query({ strategy: "nearest" }),
      createRngStreams(1).STREAM_COMBAT,
      createTargetResult(),
    );
    expect(pickIndex(out)).toBe(2);
  });

  it("R-5.7: requireLineOfSight drops a candidate the LoS predicate rejects", () => {
    const grid = new SpatialHashGrid();
    grid.insert(h(1), 1, 0);
    grid.insert(h(2), 2, 0);
    const world: TargetingWorld = {
      grid,
      buffer: createCandidateBuffer(),
      isAlive: () => true,
      matchesFilter: () => true,
      healthOf: () => 10,
      hasLineOfSight: (_from, to) => to.x >= 2, // id 1's ray is blocked
      losTo: { x: 0, y: 0, z: 0 },
      clampToGround: (x, y, z, out) => {
        out.x = x;
        out.y = y;
        out.z = z;
      },
    };
    const out = selectTargets(
      world,
      query({ strategy: "nearest", requireLineOfSight: true }),
      createRngStreams(1).STREAM_COMBAT,
      createTargetResult(),
    );
    expect(pickIndex(out)).toBe(2);
  });
});

describe("R-5.6 random_valid reproducibility", () => {
  it("R-5.6: the filtered candidate array is ascending by id (read out, not asserted in prose)", () => {
    // Mix in a wrong-faction and an out-of-range candidate so the filter chain
    // actually removes rows; the survivors must still be ascending by id, which
    // is the array `random_valid` indexes.
    const { world } = makeWorld([
      { index: 9, x: 1, z: 0, faction: "enemy", health: 10 },
      { index: 4, x: 1, z: 0, faction: "player", health: 10 }, // filtered: faction
      { index: 3, x: 1, z: 0, faction: "enemy", health: 10 },
      { index: 6, x: 999, z: 0, faction: "enemy", health: 10 }, // filtered: range
    ]);
    const buffer = buildCandidates(world, query({ rangeM: 10 }));
    const ids = buffer.entries.slice(0, buffer.length).map((e) => idx(e.handle));
    expect(ids).toEqual([3, 9]);
  });

  it("R-5.6: random_valid with the same STREAM_COMBAT state + same candidate set picks the same entity", () => {
    const candidates: Candidate[] = [
      { index: 3, x: 1, z: 0, faction: "enemy", health: 10 },
      { index: 6, x: 1, z: 0, faction: "enemy", health: 10 },
      { index: 9, x: 1, z: 0, faction: "enemy", health: 10 },
    ];
    const a = makeWorld(candidates).world;
    const b = makeWorld(candidates).world;
    const rngA = createRngStreams(42).STREAM_COMBAT;
    const rngB = createRngStreams(42).STREAM_COMBAT;

    const idsA: number[] = [];
    const idsB: number[] = [];
    for (let i = 0; i < 8; i += 1) {
      idsA.push(
        pickIndex(
          selectTargets(a, query({ strategy: "random_valid" }), rngA, createTargetResult()),
        )!,
      );
      idsB.push(
        pickIndex(
          selectTargets(b, query({ strategy: "random_valid" }), rngB, createTargetResult()),
        )!,
      );
    }
    expect(idsA).toEqual(idsB);
    // The pick genuinely varies across draws — not a constant index.
    expect(new Set(idsA).size).toBeGreaterThan(1);
  });

  it("R-5.6: random_valid with a different STREAM_COMBAT state produces a different pick at least once", () => {
    const candidates: Candidate[] = [
      { index: 3, x: 1, z: 0, faction: "enemy", health: 10 },
      { index: 6, x: 1, z: 0, faction: "enemy", health: 10 },
      { index: 9, x: 1, z: 0, faction: "enemy", health: 10 },
    ];
    const world = makeWorld(candidates).world;
    const rngA = createRngStreams(1).STREAM_COMBAT;
    const rngB = createRngStreams(2).STREAM_COMBAT;
    const a: number[] = [];
    const b: number[] = [];
    for (let i = 0; i < 12; i += 1) {
      a.push(
        pickIndex(
          selectTargets(world, query({ strategy: "random_valid" }), rngA, createTargetResult()),
        )!,
      );
      b.push(
        pickIndex(
          selectTargets(world, query({ strategy: "random_valid" }), rngB, createTargetResult()),
        )!,
      );
    }
    expect(a).not.toEqual(b);
    // The two runs use the same candidate array, so the picks must be drawable
    // from the same index space (values are candidate indices).
    expect(new Set([...a, ...b])).toEqual(new Set([3, 6, 9]));
  });
});

describe("AGENTS.md §4: targeting allocates nothing per call", () => {
  it("R-2.10: repeated resolutions reuse one candidate-buffer identity", () => {
    const { world } = makeWorld([
      { index: 3, x: 1, z: 0, faction: "enemy", health: 10 },
      { index: 6, x: 2, z: 0, faction: "enemy", health: 20 },
    ]);
    const rng = createRngStreams(1).STREAM_COMBAT;
    const out = createTargetResult();
    selectTargets(world, query({ strategy: "nearest" }), rng, out);
    const bufferRef = world.buffer;
    const entriesRef = world.buffer.entries;
    for (let i = 0; i < 5; i += 1) {
      selectTargets(world, query({ strategy: "lowest_health" }), rng, out);
    }
    expect(world.buffer).toBe(bufferRef);
    expect(world.buffer.entries).toBe(entriesRef);
  });

  it("R-5.7: a line-of-sight pass hands every candidate the SAME scratch Vec3 (no per-candidate allocation)", () => {
    // Capture the `to` object identity on each predicate call. If the service
    // allocated a fresh Vec3 per candidate, the captured references would differ
    // — so this discriminates the reuse rather than asserting it in prose.
    const grid = new SpatialHashGrid();
    grid.insert(h(3), 1, 0);
    grid.insert(h(6), 2, 0);
    grid.insert(h(9), 3, 0);
    const seen: unknown[] = [];
    const scratch = { x: 0, y: 0, z: 0 };
    const world: TargetingWorld = {
      grid,
      buffer: createCandidateBuffer(),
      isAlive: () => true,
      matchesFilter: () => true,
      healthOf: () => 10,
      hasLineOfSight: (_from, to) => {
        seen.push(to);
        return true;
      },
      losTo: scratch,
      clampToGround: (x, y, z, out) => {
        out.x = x;
        out.y = y;
        out.z = z;
      },
    };
    const out = createTargetResult();
    selectTargets(
      world,
      query({ strategy: "nearest", requireLineOfSight: true }),
      createRngStreams(1).STREAM_COMBAT,
      out,
    );

    expect(seen.length).toBe(3); // one call per candidate
    for (const ref of seen) expect(ref).toBe(scratch);
  });
});
