/**
 * `sim/world` module tests (M5-T1; `R-2.4`, `R-2.5`, `R-2.7`, `R-2.10`).
 *
 * **What these tests are for (`AGENTS.md` §4, §6).** Each test asserts a **real
 * value** derived from the rule it names, so it fails if the implementation body
 * is deleted — a test that still passes body-less is a defect. Every rule that has
 * two directions is tested in **both**: a point inside the arena must NOT be
 * clamped and one outside MUST be; a query that should hit MUST hit and one that
 * should miss MUST miss. A one-directional test cannot find a rule that rejects
 * legal input (`AGENTS.md` §6's earned lesson).
 *
 * Imports go through the module barrel `@/sim/world` (IA-1: cross-module imports
 * terminate at a barrel), so these tests also hold the public surface to `10`
 * §3.2's export list.
 */

import { describe, expect, it } from "vitest";
import {
  ARENA_WALL_HEIGHT_M,
  SPATIAL_HASH_CELL_M,
  StaticSet,
  clampToBounds,
  createStaticCandidateBuffer,
  queryStatic,
  sampleGroundHeight,
  staticCellIndex,
  type ElevationVolume,
  type GroundSurface,
  type StaticVolume,
} from "@/sim/world";

// R-2.3's ARENA_EXTENT_MAIN: 140 x 140 centred on origin (minX/maxX/minZ/maxZ).
const MAIN_BOUNDS = { minX: -70, maxX: 70, minZ: -70, maxZ: 70 };

/** A flat platform whose top is `top` metres. */
function platform(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  top: number,
  minY = 0,
): ElevationVolume {
  return { minX, maxX, minZ, maxZ, minY, maxY: top, isRamp: false };
}

/** A ramp rising from `minY` at its low edge to `maxY` at its high edge. */
function ramp(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  low: number,
  high: number,
): ElevationVolume {
  return { minX, maxX, minZ, maxZ, minY: low, maxY: high, isRamp: true };
}

/** A static volume with both blocking flags set as given. */
function solid(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  blocksLineOfSight: boolean,
  blocksProjectiles: boolean,
  minY = 0,
  maxY = 3,
): StaticVolume {
  return { minX, maxX, minY, maxY, minZ, maxZ, blocksLineOfSight, blocksProjectiles };
}

describe("sim/world barrel surface (10-modules.md §3.2)", () => {
  it("exports exactly the four §3.2 names as callables/constructors", () => {
    // §3.2's `sim/world/ground` row: sampleGroundHeight; `bounds`: clampToBounds;
    // `static`: StaticSet, queryStatic. Asserting the kinds, not just presence, so
    // a name re-exported as a wrong-shaped thing fails.
    expect(typeof sampleGroundHeight).toBe("function");
    expect(typeof clampToBounds).toBe("function");
    expect(typeof queryStatic).toBe("function");
    expect(typeof StaticSet).toBe("function");
  });

  it("R-2.10: the static grid's cell size is the rulebook's 4.0 m, imported not restated", () => {
    // The value is asserted here as R-2.10's number; that it is the *same binding*
    // as the dynamic grid's is asserted by identity of source, checked at
    // typecheck/lint time (one declaration site in `sim/spatial`).
    expect(SPATIAL_HASH_CELL_M).toBe(4.0);
    expect(staticCellIndex(0)).toBe(0);
    expect(staticCellIndex(3.999)).toBe(0);
    expect(staticCellIndex(4.0)).toBe(1);
    expect(staticCellIndex(-0.001)).toBe(-1);
  });

  it("R-2.4: ARENA_WALL_HEIGHT_M is the rulebook's 6.0 m", () => {
    expect(ARENA_WALL_HEIGHT_M).toBe(6.0);
  });
});

describe("sampleGroundHeight (R-2.5)", () => {
  const flatFloor: GroundSurface = { floorY: 0, elevation: [] };

  it("R-2.5: an empty elevation set samples the floor plane at 0", () => {
    expect(sampleGroundHeight(flatFloor, 0, 0)).toBe(0);
    expect(sampleGroundHeight(flatFloor, -69, 69)).toBe(0);
  });

  it("R-2.5: floorY is the region's own default, not a hardcoded zero", () => {
    // Non-zero floor proves the field is read rather than assumed.
    expect(sampleGroundHeight({ floorY: 2.5, elevation: [] }, 1, 1)).toBe(2.5);
  });

  it("R-2.5: on a platform's footprint the sample is the platform top", () => {
    const surface: GroundSurface = { floorY: 0, elevation: [platform(-5, 5, -5, 5, 3.0)] };
    expect(sampleGroundHeight(surface, 0, 0)).toBe(3.0);
    expect(sampleGroundHeight(surface, -5, -5)).toBe(3.0); // inclusive low corner
  });

  it("R-2.5: one unit off the platform's footprint returns to the floor (both directions)", () => {
    const surface: GroundSurface = { floorY: 0, elevation: [platform(-5, 5, -5, 5, 3.0)] };
    // Inside the footprint -> platform top; outside -> floor. A query that always
    // returned 3.0 fails the second, one that always returned 0 fails the first.
    expect(sampleGroundHeight(surface, 4.999, 0)).toBe(3.0);
    expect(sampleGroundHeight(surface, 5.001, 0)).toBe(0);
    expect(sampleGroundHeight(surface, 0, 5.001)).toBe(0);
  });

  it("R-2.5: where two platforms overlap, the sample is the higher top", () => {
    const surface: GroundSurface = {
      floorY: 0,
      elevation: [platform(-5, 5, -5, 5, 3.0), platform(-2, 2, -2, 2, 4.5)],
    };
    expect(sampleGroundHeight(surface, 0, 0)).toBe(4.5);
    // And the higher platform's top is not applied outside its own footprint.
    expect(sampleGroundHeight(surface, 4, 4)).toBe(3.0);
  });

  it("R-2.5: a ramp interpolates linearly from its low edge to its high edge", () => {
    // Footprint 0..10 on X, so the longer axis is X: height rises 0 -> 4 across it.
    const surface: GroundSurface = { floorY: 0, elevation: [ramp(0, 10, -1, 1, 0, 4)] };
    expect(sampleGroundHeight(surface, 0, 0)).toBe(0);
    expect(sampleGroundHeight(surface, 5, 0)).toBe(2); // midpoint
    expect(sampleGroundHeight(surface, 10, 0)).toBe(4); // high edge
  });

  it("R-2.5: a ramp's height varies along the long axis and is constant across the short one", () => {
    // The same 0..4 rise must not be applied along Z, where the footprint is 2 wide.
    const surface: GroundSurface = { floorY: 0, elevation: [ramp(0, 10, -1, 1, 0, 4)] };
    expect(sampleGroundHeight(surface, 5, -1)).toBe(2);
    expect(sampleGroundHeight(surface, 5, 1)).toBe(2);
    // A ramp is not its flat `maxY` everywhere: the low edge proves interpolation.
    expect(sampleGroundHeight(surface, 0, 0)).not.toBe(4);
  });

  it("R-2.5: an off-ramp sample is the floor, not the ramp's high edge (both directions)", () => {
    const surface: GroundSurface = { floorY: 0, elevation: [ramp(0, 10, -1, 1, 0, 4)] };
    expect(sampleGroundHeight(surface, 9, 0)).toBeCloseTo(3.6, 10);
    expect(sampleGroundHeight(surface, 10.5, 0)).toBe(0); // just past the high edge
    expect(sampleGroundHeight(surface, -0.5, 0)).toBe(0); // just before the low edge
  });

  it("R-2.5: a ramp whose long axis is Z interpolates along Z", () => {
    // Footprint 4 wide on X, 20 long on Z -> the Z axis is the rise axis.
    const surface: GroundSurface = { floorY: 0, elevation: [ramp(0, 4, 0, 20, 1, 5)] };
    expect(sampleGroundHeight(surface, 2, 0)).toBe(1);
    expect(sampleGroundHeight(surface, 2, 10)).toBe(3);
    expect(sampleGroundHeight(surface, 2, 20)).toBe(5);
    // Constant across X, the short axis.
    expect(sampleGroundHeight(surface, 0, 10)).toBe(3);
    expect(sampleGroundHeight(surface, 4, 10)).toBe(3);
  });

  it("R-2.5: sampling is order-independent — the platform list order cannot change the result", () => {
    // R-16.4's iteration-order guarantee: the query is a running maximum, so
    // reversing the input must give the identical number.
    const a = platform(-5, 5, -5, 5, 3.0);
    const b = platform(-2, 2, -2, 2, 4.5);
    const forward: GroundSurface = { floorY: 1, elevation: [a, b] };
    const reversed: GroundSurface = { floorY: 1, elevation: [b, a] };
    for (const [x, z] of [
      [0, 0],
      [4, 4],
      [-3, 0],
      [99, 99],
    ] as const) {
      expect(sampleGroundHeight(forward, x, z)).toBe(sampleGroundHeight(reversed, x, z));
    }
  });

  it("R-2.5: sampling a flat floor is pure — repeated calls agree and no state is held", () => {
    const surface: GroundSurface = { floorY: 0, elevation: [platform(0, 1, 0, 1, 7)] };
    const first = sampleGroundHeight(surface, 0.5, 0.5);
    sampleGroundHeight(surface, 50, 50);
    expect(sampleGroundHeight(surface, 0.5, 0.5)).toBe(first);
  });
});

describe("clampToBounds (R-2.4)", () => {
  it("R-2.4: a position strictly inside the arena is NOT moved (the negative direction)", () => {
    // The half of the test a clamp-that-always-clamps cannot pass.
    const clamped = clampToBounds({ x: 3, y: 2, z: -4 }, 0.5, MAIN_BOUNDS);
    expect(clamped.x).toBe(3);
    expect(clamped.z).toBe(-4);
    expect(clamped.y).toBe(2);
  });

  it("R-2.4: a position exactly on the legal interior edge is NOT moved", () => {
    const clamped = clampToBounds({ x: 69.5, y: 0, z: -69.5 }, 0.5, MAIN_BOUNDS);
    expect(clamped.x).toBe(69.5); // maxX(70) - r(0.5)
    expect(clamped.z).toBe(-69.5); // minZ(-70) + r(0.5)
  });

  it("R-2.4: beyond the +X wall it clamps to maxX - radius (the positive direction)", () => {
    const clamped = clampToBounds({ x: 100, y: 1, z: 10 }, 0.5, MAIN_BOUNDS);
    expect(clamped.x).toBe(69.5);
    expect(clamped.z).toBe(10); // untouched axis stays put
    expect(clamped.y).toBe(1); // the wall is vertical; R-2.4 does not bound y
  });

  it("R-2.4: beyond the -X wall it clamps to minX + radius", () => {
    expect(clampToBounds({ x: -100, y: 0, z: 0 }, 0.4, MAIN_BOUNDS).x).toBe(-69.6);
  });

  it("R-2.4: beyond the +Z and -Z walls it clamps on Z only", () => {
    const high = clampToBounds({ x: 5, y: 0, z: 500 }, 0.4, MAIN_BOUNDS);
    expect(high.z).toBe(69.6);
    expect(high.x).toBe(5);
    const low = clampToBounds({ x: 5, y: 0, z: -500 }, 0.4, MAIN_BOUNDS);
    expect(low.z).toBe(-69.6);
    expect(low.x).toBe(5);
  });

  it("R-2.4: a position outside a corner clamps on both axes at once", () => {
    const clamped = clampToBounds({ x: 999, y: 0, z: -999 }, 1, MAIN_BOUNDS);
    expect(clamped.x).toBe(69);
    expect(clamped.z).toBe(-69);
  });

  it("R-2.4: the margin is the caller's collision radius, so a fatter unit stops further in", () => {
    const thin = clampToBounds({ x: 100, y: 0, z: 0 }, 0.4, MAIN_BOUNDS);
    const fat = clampToBounds({ x: 100, y: 0, z: 0 }, 2.0, MAIN_BOUNDS);
    expect(thin.x).toBe(69.6);
    expect(fat.x).toBe(68.0);
    expect(fat.x).toBeLessThan(thin.x);
  });

  it("R-2.4: the boss arena footprint clamps to its own extent, not the main one (R-2.3)", () => {
    // ARENA_EXTENT_BOSS = 90 x 90 centred on origin.
    const boss = { minX: -45, maxX: 45, minZ: -45, maxZ: 45 };
    expect(clampToBounds({ x: 100, y: 0, z: 0 }, 0.5, boss).x).toBe(44.5);
    // The main arena would have allowed x = 69.5; the point is the bound is read.
    expect(clampToBounds({ x: 44.5, y: 0, z: 0 }, 0.5, boss).x).toBe(44.5);
  });

  it("R-2.4: a bounds narrower than 2r collapses to a range that is never inverted", () => {
    // minX=0, maxX=0.5, r=1 -> min(0+1, 0.5-1) = -0.5, max(0+1, 0.5-1) = 1, so the
    // interior collapses to [-0.5, 1]. The guarantee is that min <= max always:
    // without the Math.min/Math.max pairing this would be [1, -0.5] and `clamp`
    // would return the inverted `max` for any input, silently teleporting a unit.
    const tiny = { minX: 0, maxX: 0.5, minZ: 0, maxZ: 0.5 };
    const clamped = clampToBounds({ x: 5, y: 0, z: -5 }, 1, tiny);
    expect(clamped.x).toBe(1); // the collapsed upper bound, not a NaN or an inversion
    expect(clamped.z).toBe(-0.5); // the collapsed lower bound on the -Z side
    // The point of collapse: any input lands inside one shared interval, and it is
    // the same interval whichever side the input came from.
    const fromOtherSide = clampToBounds({ x: -5, y: 0, z: 5 }, 1, tiny);
    expect(fromOtherSide.x).toBe(-0.5);
    expect(fromOtherSide.z).toBe(1);
  });

  it("R-2.4: a bounds exactly 2r wide pins both units to the single legal point", () => {
    // Interior is exactly [1, 1]; both an inside and an outside input agree.
    const exact = { minX: 0, maxX: 2, minZ: 0, maxZ: 2 };
    expect(clampToBounds({ x: 1, y: 0, z: 1 }, 1, exact).x).toBe(1);
    expect(clampToBounds({ x: 99, y: 0, z: -99 }, 1, exact).x).toBe(1);
    expect(clampToBounds({ x: 99, y: 0, z: -99 }, 1, exact).z).toBe(1);
  });

  it("R-2.4: clamping is idempotent — clamping a clamped position changes nothing", () => {
    const once = clampToBounds({ x: 500, y: 0, z: -500 }, 0.5, MAIN_BOUNDS);
    const twice = clampToBounds({ x: once.x, y: once.y, z: once.z }, 0.5, MAIN_BOUNDS);
    expect(twice).toEqual(once);
  });

  it("R-2.4: the clamp is pure — it does not mutate the input position", () => {
    const position = { x: 500, y: 1, z: -500 };
    clampToBounds(position, 0.5, MAIN_BOUNDS);
    expect(position).toEqual({ x: 500, y: 1, z: -500 });
  });
});

describe("StaticSet + queryStatic (R-2.7, R-2.10)", () => {
  /** Three well-separated obstacles plus one that does not block LoS/projectiles. */
  function buildSet(): StaticSet {
    return new StaticSet(MAIN_BOUNDS, ARENA_WALL_HEIGHT_M, [
      solid(-10, -8, -10, -8, true, true), // index 0: far corner (-X,-Z)
      solid(20, 24, 20, 24, true, true), // index 1: far corner (+X,+Z)
      solid(-14, -12, 20, 22, true, true), // index 2: (-X,+Z)
      solid(0, 2, 0, 2, false, false), // index 3: origin, blocks neither
    ]);
  }

  it("R-2.7: the set reports how many static volumes it holds", () => {
    expect(buildSet().size).toBe(4);
    expect(new StaticSet(MAIN_BOUNDS, ARENA_WALL_HEIGHT_M, []).size).toBe(0);
  });

  it("R-2.7: a query overlapping one obstacle hits exactly that record", () => {
    const out = queryStatic(
      buildSet(),
      { minX: -11, maxX: -7, minZ: -11, maxZ: -7 },
      createStaticCandidateBuffer(),
    );
    expect(out.length).toBe(1);
    expect(Array.from(out.indices.slice(0, out.length))).toEqual([0]);
  });

  it("R-2.7: a query in empty space misses (the negative direction)", () => {
    const out = queryStatic(
      buildSet(),
      { minX: 50, maxX: 52, minZ: 50, maxZ: 52 },
      createStaticCandidateBuffer(),
    );
    expect(out.length).toBe(0);
  });

  it("R-2.7: a query between two obstacles misses both, while a straddling one hits both", () => {
    const set = buildSet();
    // The gap between index 0 (x -10..-8) and index 3 (x 0..2) holds nothing.
    const gap = queryStatic(
      set,
      { minX: -5, maxX: -4, minZ: -5, maxZ: -4 },
      createStaticCandidateBuffer(),
    );
    expect(gap.length).toBe(0);
    // A rect wide enough to reach both footprints returns both.
    const wide = queryStatic(
      set,
      { minX: -9, maxX: 1, minZ: -9, maxZ: 1 },
      createStaticCandidateBuffer(),
    );
    expect(Array.from(wide.indices.slice(0, wide.length))).toEqual([0, 3]);
  });

  it("R-2.11: results are ascending by record index regardless of input order", () => {
    const set = buildSet();
    // A rect covering all four; the ascending order must come out either way.
    const all = queryStatic(
      set,
      { minX: -20, maxX: 30, minZ: -20, maxZ: 30 },
      createStaticCandidateBuffer(),
    );
    expect(Array.from(all.indices.slice(0, all.length))).toEqual([0, 1, 2, 3]);
  });

  it("R-2.11: the query is deterministic across repeated calls and fresh buffers", () => {
    const set = buildSet();
    const rect = { minX: -20, maxX: 30, minZ: -20, maxZ: 30 };
    const first = queryStatic(set, rect, createStaticCandidateBuffer());
    const firstSnapshot = Array.from(first.indices.slice(0, first.length));
    for (let i = 0; i < 5; i += 1) {
      const again = queryStatic(set, rect, createStaticCandidateBuffer());
      expect(Array.from(again.indices.slice(0, again.length))).toEqual(firstSnapshot);
    }
  });

  it("R-2.11: a volume bucketed into several cells is reported once, not once per cell", () => {
    // A 12 m-wide box spans four cells of the 4 m grid on X; a query covering it
    // must still return a single index.
    const set = new StaticSet(MAIN_BOUNDS, ARENA_WALL_HEIGHT_M, [solid(-6, 6, -6, 6, true, true)]);
    const out = queryStatic(
      set,
      { minX: -7, maxX: 7, minZ: -7, maxZ: 7 },
      createStaticCandidateBuffer(),
    );
    expect(out.length).toBe(1);
    expect(out.indices[0]).toBe(0);
  });

  it("R-2.7: touching edges count as overlapping (inclusive bounds)", () => {
    const set = new StaticSet(MAIN_BOUNDS, ARENA_WALL_HEIGHT_M, [solid(0, 4, 0, 4, true, true)]);
    // Query whose maxX is exactly the volume's minX.
    const touch = queryStatic(
      set,
      { minX: -4, maxX: 0, minZ: -4, maxZ: 0 },
      createStaticCandidateBuffer(),
    );
    expect(touch.length).toBe(1);
    // One epsilon clear of it does not touch.
    const clear = queryStatic(
      set,
      { minX: -4, maxX: -0.001, minZ: -4, maxZ: -0.001 },
      createStaticCandidateBuffer(),
    );
    expect(clear.length).toBe(0);
  });

  it("R-5.11/§5.5: the projectile filter admits only blocksProjectiles volumes", () => {
    const set = buildSet(); // index 3 blocks neither
    const rect = { minX: -20, maxX: 30, minZ: -20, maxZ: 30 };
    const all = queryStatic(set, rect, createStaticCandidateBuffer());
    expect(all.length).toBe(4);
    const blockers = queryStatic(set, rect, createStaticCandidateBuffer(), "blocksProjectiles");
    expect(Array.from(blockers.indices.slice(0, blockers.length))).toEqual([0, 1, 2]);
    // Both directions: the non-blocker misses the filtered query but hits the unfiltered one.
    expect(Array.from(blockers.indices.slice(0, blockers.length))).not.toContain(3);
  });

  it("R-5.7/§5.4: the line-of-sight filter admits only blocksLineOfSight volumes", () => {
    const set = new StaticSet(MAIN_BOUNDS, ARENA_WALL_HEIGHT_M, [
      solid(0, 2, 0, 2, true, true), // blocks LoS
      solid(4, 6, 0, 2, false, true), // blocks projectiles only
    ]);
    const rect = { minX: -1, maxX: 7, minZ: -1, maxZ: 3 };
    const los = queryStatic(set, rect, createStaticCandidateBuffer(), "blocksLineOfSight");
    expect(Array.from(los.indices.slice(0, los.length))).toEqual([0]);
    const proj = queryStatic(set, rect, createStaticCandidateBuffer(), "blocksProjectiles");
    expect(Array.from(proj.indices.slice(0, proj.length))).toEqual([0, 1]);
  });

  it("R-2.7: filtering is by flag, so a filter that matches nothing misses", () => {
    const set = new StaticSet(MAIN_BOUNDS, ARENA_WALL_HEIGHT_M, [solid(0, 2, 0, 2, false, false)]);
    const los = queryStatic(
      set,
      { minX: -1, maxX: 3, minZ: -1, maxZ: 3 },
      createStaticCandidateBuffer(),
      "blocksLineOfSight",
    );
    expect(los.length).toBe(0);
  });

  it("R-2.10: the query buffer is reused — a second query resets the length and does not accumulate", () => {
    const set = buildSet();
    const buffer = createStaticCandidateBuffer();
    const wide = queryStatic(set, { minX: -20, maxX: 30, minZ: -20, maxZ: 30 }, buffer);
    expect(wide.length).toBe(4);
    const narrow = queryStatic(set, { minX: 50, maxX: 52, minZ: 50, maxZ: 52 }, buffer);
    expect(narrow.length).toBe(0); // not 4 — the count was cleared
    expect(narrow).toBe(buffer); // same object, no allocation
  });

  it("R-2.7: an empty set returns nothing for any query", () => {
    const empty = new StaticSet(MAIN_BOUNDS, ARENA_WALL_HEIGHT_M, []);
    const out = queryStatic(
      empty,
      { minX: -20, maxX: 30, minZ: -20, maxZ: 30 },
      createStaticCandidateBuffer(),
    );
    expect(out.length).toBe(0);
  });

  it("R-2.7: volumeAt exposes the record the query returned, so an index is usable", () => {
    const set = buildSet();
    const hit = queryStatic(
      set,
      { minX: -11, maxX: -7, minZ: -11, maxZ: -7 },
      createStaticCandidateBuffer(),
    );
    const index = hit.indices[0]!;
    expect(set.volumeAt(index)).toEqual(solid(-10, -8, -10, -8, true, true));
    expect(set.volumeAt(999)).toBeUndefined();
  });

  it("R-2.4: the set carries the region's bounds and wall height for its consumers", () => {
    const set = buildSet();
    expect(set.bounds).toEqual(MAIN_BOUNDS);
    expect(set.wallHeightM).toBe(6.0);
  });
});
