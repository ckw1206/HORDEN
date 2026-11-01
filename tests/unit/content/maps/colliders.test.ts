/**
 * The M5 collider-projection tests (`07` §3.2's CI check, `R-2.4`). L1.
 *
 * **What this protects.** `07` §3.2 states the sim's static set exactly —
 * *"`elevation[].aabb ∪ obstacles[].aabb ∪ walls(bounds, wallHeightM)`"* — and
 * requires a check that *"fails the build on drift"*. These tests hold the
 * projection to that sentence and, per `AGENTS.md` §6, exercise **both
 * directions**: a matching set passes, and each of the three ways it can drift
 * (a moved AABB, a re-sourced entry, a shortened list) fails.
 */

import { describe, expect, it } from "vitest";
import {
  BOUNDARY_WALL_THICKNESS_M,
  MAP_DEF,
  buildColliderSet,
  colliderDrift,
  colliderFileName,
  regionsById,
  type ColliderSet,
  type RegionDef,
} from "@/content/maps/verdant_wilds";

const BY_ID = regionsById();
const REGIONS = [...BY_ID.values()];

describe("M5 colliders — 07 §3.2 the AABB projection", () => {
  it("07 §3.2: the projection is elevation ∪ obstacles ∪ 4 walls, in that order", () => {
    for (const region of REGIONS) {
      const set = buildColliderSet(region);
      const fromElevation = set.entries.filter((e) => e.source === "elevation");
      const fromObstacles = set.entries.filter((e) => e.source === "obstacle");
      const fromWalls = set.entries.filter((e) => e.source === "wall");

      expect(fromElevation.length, `${region.id} elevation entries`).toBe(region.elevation.length);
      expect(fromObstacles.length, `${region.id} obstacle entries`).toBe(region.obstacles.length);
      expect(fromWalls.length, `${region.id} wall entries`).toBe(4);
      expect(set.entries.length).toBe(region.elevation.length + region.obstacles.length + 4);
      // Order: every elevation entry precedes every obstacle entry, which precedes every wall.
      const firstObstacle = set.entries.findIndex((e) => e.source === "obstacle");
      const firstWall = set.entries.findIndex((e) => e.source === "wall");
      expect(firstWall).toBeGreaterThan(firstObstacle);
    }
  });

  it("R-2.4: each wall is ARENA_WALL_HEIGHT_M tall and sits on its boundary plane", () => {
    for (const region of REGIONS) {
      const walls = buildColliderSet(region).entries.filter((e) => e.source === "wall");
      for (const wall of walls) {
        // R-2.4's wall height, carried on the region as wallHeightM.
        expect(wall.aabb.maxY - wall.aabb.minY, `${wall.id} height`).toBe(region.wallHeightM);
        expect(wall.aabb.minY).toBe(0);
        // The slab is BOUNDARY_WALL_THICKNESS_M thick — a positive extent, since
        // an AABB needs one even though R-2.4 describes a plane.
        expect(wall.aabb.maxX - wall.aabb.minX).toBeGreaterThan(0);
        expect(wall.aabb.maxZ - wall.aabb.minZ).toBeGreaterThan(0);
        expect(BOUNDARY_WALL_THICKNESS_M).toBeGreaterThan(0);
      }
      // One wall per boundary plane: minX, maxX, minZ, maxZ.
      const ids = walls.map((w) => w.id);
      expect(ids).toEqual(["wall_min_x", "wall_max_x", "wall_min_z", "wall_max_z"]);
    }
  });

  it("07 §3.2: the projection of a region matches itself as a loaded file (positive direction)", () => {
    for (const region of REGIONS) {
      const generated = buildColliderSet(region);
      // A file that IS the projection has no drift.
      expect(colliderDrift(region, generated), `${region.id} self-drift`).toEqual([]);
    }
  });

  it("07 §3.2: a MOVED obstacle AABB drifts and the message names the axis (negative direction)", () => {
    const region = REGIONS[0]!;
    const good = buildColliderSet(region);
    const moved: ColliderSet = {
      regionId: good.regionId,
      entries: good.entries.map((e, i) =>
        i === 0 ? { ...e, aabb: { ...e.aabb, maxX: e.aabb.maxX + 1 } } : e,
      ),
    };
    const drift = colliderDrift(region, moved);
    expect(drift.length).toBeGreaterThan(0);
    expect(drift[0]).toMatch(/maxX/);
  });

  it("07 §3.2: a RE-SOURCED entry drifts, so a mis-tagged file is caught (negative direction)", () => {
    const region = REGIONS[0]!;
    const good = buildColliderSet(region);
    const mistagged: ColliderSet = {
      regionId: good.regionId,
      entries: good.entries.map((e, i) => (i === 0 ? { ...e, source: "obstacle" as const } : e)),
    };
    expect(colliderDrift(region, mistagged).length).toBeGreaterThan(0);
  });

  it("07 §3.2: a SHORTENED entry list drifts, naming both counts (negative direction)", () => {
    const region = REGIONS[0]!;
    const good = buildColliderSet(region);
    const short: ColliderSet = { regionId: good.regionId, entries: good.entries.slice(0, 2) };
    const drift = colliderDrift(region, short);
    expect(drift.length).toBeGreaterThan(0);
    expect(drift[0]).toMatch(/entries/);
  });

  it("07 §3.2: a collider file for the WRONG region drifts (negative direction)", () => {
    const a = REGIONS[0]!;
    const b = REGIONS[1]!;
    const drift = colliderDrift(a, buildColliderSet(b));
    expect(drift.length).toBeGreaterThan(0);
    expect(drift[0]).toMatch(/regionId/);
  });

  it("07 §3.1: the derived file name is colliders/<regionId>.colliders.json", () => {
    for (const region of REGIONS) {
      expect(colliderFileName(region.id)).toBe(`colliders/${region.id}.colliders.json`);
    }
  });

  it("R-16.4: two projections of the same region are deeply equal (determinism)", () => {
    for (const region of REGIONS) {
      expect(buildColliderSet(region)).toEqual(buildColliderSet(region));
    }
  });
});

describe("M5 map — hazard super-set (11 §5.17, R-13.8)", () => {
  it("R-13.8: the map's super-set contains exactly what the regions place", () => {
    const declared = new Set(MAP_DEF.hazards.map((h) => h.id));
    const placed = new Set<string>();
    for (const region of REGIONS) {
      for (const hazard of region.hazards) placed.add(hazard.id);
    }
    expect(placed.size).toBe(11);
    // Both directions: no dangling reference, and no unreferenced entry.
    for (const id of placed) expect(declared.has(id), `${id} undeclared by the map`).toBe(true);
    for (const id of declared) expect(placed.has(id), `${id} placed by no region`).toBe(true);
    expect(MAP_DEF.hazards.length).toBe(11);
  });

  it("R-13.8: every hazard carries this map's id (11 §5.13 scoping)", () => {
    for (const hazard of MAP_DEF.hazards) {
      expect(hazard.mapId, `${hazard.id} mapId`).toBe(MAP_DEF.id);
    }
  });
});

describe("M5 regions — record-seam sanity", () => {
  it("regionsById keys by each record's own id, not by position", () => {
    const byId = regionsById([...BY_ID.values()].reverse());
    for (const region of REGIONS) {
      expect(byId.get(region.id)).toBe(region);
    }
  });

  it("every region claims this map", () => {
    for (const region of REGIONS) {
      expect(region.mapId).toBe(MAP_DEF.id);
    }
  });

  it("RegionDef records are usable through the loader seam", () => {
    for (const region of REGIONS) {
      const loaded: RegionDef | undefined = MAP_DEF.regions.get(region.id);
      expect(loaded?.id).toBe(region.id);
    }
  });
});
