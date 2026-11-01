import { describe, expect, it } from "vitest";

/**
 * `R-11.15` — spawn placement.
 *
 * The assertion the rule turns on is the **hard floor**: `R-11.15` says *"Never
 * spawn within `SPAWN_MIN_PLAYER_DIST_M` of the player"*, unconditionally. The
 * floor is tested on **both** placement paths — the ring and the anchor fallback
 * — because the anchor path is the one that can violate it in practice: an anchor
 * is a property of the arena, not of the player's position, so a player standing
 * on an anchor would otherwise spawn inside the floor.
 *
 * The rule's other two rejections are tested in both directions too: an obstacle
 * or out-of-bounds point must be refused, and a clear in-bounds point must be
 * accepted. A test that only checked refusals would pass against a function that
 * refused everything.
 */

import {
  isLegalRingPoint,
  nearestAnchorWithin,
  NO_ANCHOR_INDEX,
  placeSpawn,
  type PlacementSurface,
} from "@/sim/spawn";
import {
  SPAWN_ANCHOR_MAX_M,
  SPAWN_MIN_PLAYER_DIST_M,
  SPAWN_PLACEMENT_MAX_TRIES,
  SPAWN_RING_MAX_M,
  SPAWN_RING_MIN_M,
} from "@/content/balance";
import { createRngStreams } from "@/core/rng";

/** An open 400x400 arena with no obstacles and no anchors. */
function openSurface(): PlacementSurface {
  return {
    bounds: { minX: -200, maxX: 200, minZ: -200, maxZ: 200 },
    obstacles: [],
    anchors: [],
  };
}

function newResult() {
  return {
    pos: { x: 0, y: 0, z: 0 },
    ok: false,
    tries: 0,
    usedAnchor: false,
  };
}

function stream(seed: number) {
  return createRngStreams(seed).STREAM_SIM;
}

describe("R-11.15 the hard floor is never violated", () => {
  it("R-11.15: a ring spawn is never inside SPAWN_MIN_PLAYER_DIST_M", () => {
    // Property: many placements from many player positions, all respecting the
    // floor. A missing floor check shows up as a distance below 15.0.
    const rng = stream(1);
    for (let i = 0; i < 500; i += 1) {
      const px = (i % 20) * 3;
      const pz = Math.floor(i / 20) * 3;
      const out = newResult();
      placeSpawn(out, openSurface(), px, pz, rng);
      if (!out.ok) continue;
      const dx = out.pos.x - px;
      const dz = out.pos.z - pz;
      const dist = Math.sqrt(dx * dx + dz * dz);
      expect(dist).toBeGreaterThanOrEqual(SPAWN_MIN_PLAYER_DIST_M);
    }
  });

  it("R-11.15: the floor holds on the ANCHOR path too", () => {
    // The path that can break in practice. The only anchor sits exactly on the
    // player, so it is inside the floor; no ring position is placeable because
    // the arena is small enough that the ring band falls outside bounds. The
    // placement must therefore FAIL rather than spawn inside the floor.
    const surface: PlacementSurface = {
      // A tiny arena: every ring point (18..30 m out) lands outside bounds.
      bounds: { minX: -1, maxX: 1, minZ: -1, maxZ: 1 },
      obstacles: [],
      anchors: [{ x: 0, y: 0, z: 0 }],
    };
    const out = newResult();
    placeSpawn(out, surface, 0, 0, stream(4));
    expect(out.ok).toBe(false);
    // And the anchor specifically never became the position.
    expect(out.usedAnchor).toBe(false);
  });

  it("R-11.15: an anchor outside the floor is usable when it is far enough", () => {
    // The positive direction of the anchor path, so the test above is not
    // satisfied by a fallback that never works at all.
    const surface: PlacementSurface = {
      bounds: { minX: -1, maxX: 1, minZ: -1, maxZ: 1 },
      obstacles: [],
      // 20 m away: outside the 15 m floor, inside SPAWN_ANCHOR_MAX_M.
      anchors: [{ x: 20, y: 0, z: 0 }],
    };
    const out = newResult();
    placeSpawn(out, surface, 0, 0, stream(4));
    expect(out.ok).toBe(true);
    expect(out.usedAnchor).toBe(true);
    expect(out.pos.x).toBe(20);
  });

  it("R-11.15: isLegalRingPoint refuses a point inside the floor", () => {
    // Directly, in both directions, at the boundary.
    expect(isLegalRingPoint(openSurface(), 10, 0, 0, 0)).toBe(false);
    expect(isLegalRingPoint(openSurface(), 14.999, 0, 0, 0)).toBe(false);
    expect(isLegalRingPoint(openSurface(), SPAWN_MIN_PLAYER_DIST_M, 0, 0, 0)).toBe(true);
    expect(isLegalRingPoint(openSurface(), 20, 0, 0, 0)).toBe(true);
  });
});

describe("R-11.15 ring geometry", () => {
  it("R-11.15: a ring spawn lands within [SPAWN_RING_MIN_M, SPAWN_RING_MAX_M]", () => {
    // Property: every successful ring placement is inside the declared band. A
    // radius drawn outside it fails here.
    const rng = stream(21);
    let checked = 0;
    for (let i = 0; i < 400; i += 1) {
      const px = (i % 10) * 5;
      const pz = Math.floor(i / 10) * 5;
      const out = newResult();
      placeSpawn(out, openSurface(), px, pz, rng);
      if (!out.ok || out.usedAnchor) continue;
      const dx = out.pos.x - px;
      const dz = out.pos.z - pz;
      const dist = Math.sqrt(dx * dx + dz * dz);
      expect(dist).toBeGreaterThanOrEqual(SPAWN_RING_MIN_M - 1e-9);
      expect(dist).toBeLessThanOrEqual(SPAWN_RING_MAX_M + 1e-9);
      checked += 1;
    }
    // Guard against a vacuous pass: the loop must actually have placed spawns.
    expect(checked).toBeGreaterThan(100);
  });

  it("R-11.15: isLegalRingPoint refuses an obstacle and accepts clear ground", () => {
    // Both directions for the obstacle rejection.
    const surface: PlacementSurface = {
      bounds: { minX: -200, maxX: 200, minZ: -200, maxZ: 200 },
      obstacles: [{ minX: 18, maxX: 22, minZ: -2, maxZ: 2 }],
      anchors: [],
    };
    // Inside the box: refused.
    expect(isLegalRingPoint(surface, 20, 0, 0, 0)).toBe(false);
    // Just outside it: accepted (the floor is satisfied at these distances).
    expect(isLegalRingPoint(surface, 25, 0, 0, 0)).toBe(true);
  });

  it("R-11.15: isLegalRingPoint refuses a point outside bounds", () => {
    // Both directions for the bounds rejection, at the boundary.
    const surface: PlacementSurface = {
      bounds: { minX: -30, maxX: 30, minZ: -30, maxZ: 30 },
      obstacles: [],
      anchors: [],
    };
    expect(isLegalRingPoint(surface, 31, 0, 0, 0)).toBe(false);
    expect(isLegalRingPoint(surface, -31, 0, 0, 0)).toBe(false);
    expect(isLegalRingPoint(surface, 29, 0, 0, 0)).toBe(true);
    // The x=0 edge is inside for a point 20 m out along z.
    expect(isLegalRingPoint(surface, 0, 20, 0, 0)).toBe(true);
  });

  it("R-11.15: at most SPAWN_PLACEMENT_MAX_TRIES ring attempts are made", () => {
    // The try budget is the rule's. A surface that can never place must stop at
    // the cap rather than looping, and must then skip the tick.
    const surface: PlacementSurface = {
      bounds: { minX: -0.5, maxX: 0.5, minZ: -0.5, maxZ: 0.5 },
      obstacles: [],
      anchors: [],
    };
    const out = newResult();
    placeSpawn(out, surface, 0, 0, stream(6));
    expect(out.ok).toBe(false);
    expect(out.tries).toBe(SPAWN_PLACEMENT_MAX_TRIES);
    expect(out.tries).toBe(8);
  });
});

describe("R-11.15 anchor selection", () => {
  it("R-11.15: the NEAREST anchor within SPAWN_ANCHOR_MAX_M is chosen", () => {
    // Nearest wins, not first or last in the array.
    const surface: PlacementSurface = {
      bounds: { minX: -200, maxX: 200, minZ: -200, maxZ: 200 },
      obstacles: [],
      anchors: [
        { x: 40, y: 0, z: 0 },
        { x: 20, y: 0, z: 0 },
        { x: 30, y: 0, z: 0 },
      ],
    };
    expect(nearestAnchorWithin(surface, 0, 0)).toBe(1);
  });

  it("R-11.15: an anchor beyond SPAWN_ANCHOR_MAX_M is not selected", () => {
    // Both directions of the range gate.
    const surface: PlacementSurface = {
      bounds: { minX: -200, maxX: 200, minZ: -200, maxZ: 200 },
      obstacles: [],
      anchors: [{ x: SPAWN_ANCHOR_MAX_M + 1, y: 0, z: 0 }],
    };
    expect(nearestAnchorWithin(surface, 0, 0)).toBe(NO_ANCHOR_INDEX);

    const inside: PlacementSurface = {
      ...surface,
      anchors: [{ x: SPAWN_ANCHOR_MAX_M - 1, y: 0, z: 0 }],
    };
    expect(nearestAnchorWithin(inside, 0, 0)).toBe(0);
  });

  it("R-11.15/R-16.4: an exact distance tie resolves to the lower index", () => {
    // `R-11.15` says "nearest ranked spawnAnchor". Rank order is array order, and
    // a strict `<` comparison makes an exact tie resolve to the better-ranked
    // (lower-index) anchor rather than to whichever the loop happened to see
    // last. A `<=` comparison would pick index 1 here.
    const surface: PlacementSurface = {
      bounds: { minX: -200, maxX: 200, minZ: -200, maxZ: 200 },
      obstacles: [],
      anchors: [
        { x: 20, y: 0, z: 0 },
        { x: -20, y: 0, z: 0 },
      ],
    };
    expect(nearestAnchorWithin(surface, 0, 0)).toBe(0);
  });

  it("R-11.15: no anchors means no anchor fallback", () => {
    expect(nearestAnchorWithin(openSurface(), 0, 0)).toBe(NO_ANCHOR_INDEX);
  });
});

describe("R-11.15 placement determinism", () => {
  it("R-11.15/R-16.2: the same seed places the same point", () => {
    // Placement draws its angle from STREAM_SIM (`R-11.15`), so two identical
    // runs must agree exactly.
    const a = newResult();
    const b = newResult();
    placeSpawn(a, openSurface(), 3, 7, stream(31));
    placeSpawn(b, openSurface(), 3, 7, stream(31));
    expect(a.ok).toBe(b.ok);
    expect(a.pos.x).toBe(b.pos.x);
    expect(a.pos.z).toBe(b.pos.z);
    expect(a.tries).toBe(b.tries);
  });

  it("R-11.15: a different seed places a different point (the control)", () => {
    // Without this, the determinism test above would pass against a function
    // that ignored the stream entirely.
    const a = newResult();
    const b = newResult();
    placeSpawn(a, openSurface(), 3, 7, stream(31));
    placeSpawn(b, openSurface(), 3, 7, stream(32));
    expect(a.pos.x === b.pos.x && a.pos.z === b.pos.z).toBe(false);
  });

  it("R-11.15: the placement result is total — it never throws on a degenerate arena", () => {
    // An inverted/degenerate bounds must report failure rather than throw: the
    // director calls this on the tick path and has no error channel there.
    const degenerate: PlacementSurface = {
      bounds: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 },
      obstacles: [],
      anchors: [],
    };
    const out = newResult();
    expect(() => placeSpawn(out, degenerate, 0, 0, stream(2))).not.toThrow();
    expect(out.ok).toBe(false);
  });
});
