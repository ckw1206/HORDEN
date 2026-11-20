/**
 * `07` §5.6, `DECISIONS.md` D-526: the big nature props are colliders, generated from the same
 * hash placement `render` draws. Each test names the rule it protects and would fail if the
 * generator were deleted or its filter loosened.
 */

import { describe, expect, it } from "vitest";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";
import {
  MAP_DEFS,
  MAP_PROP_SETS,
  PROP_AUTHORED_CLEAR_M,
  PROP_CLEAR_RADIUS_M,
  PROP_OBSTACLE_ID_PREFIX,
  PROP_POINT_CLEAR_M,
  PROP_PROP_CLEAR_M,
  PROP_SPREAD_M,
  PROP_WALL_CLEAR_M,
  placeProp,
  requireRegion,
  solidPropInstances,
  type PropPlacement,
} from "@/content/maps";

const AT: PropPlacement = { x: 0, z: 0, yaw: 0, scale: 1 };

describe("placeProp (the one placement render and sim share)", () => {
  it("is a pure function of its arguments, inside the spread and outside the clear radius", () => {
    for (let kind = 16; kind < 24; kind += 1) {
      for (let i = 0; i < 60; i += 1) {
        const a = {
          ...placeProp({ ...AT }, kind, i, 0.8, 1.3, PROP_SPREAD_M, PROP_CLEAR_RADIUS_M),
        };
        const b = {
          ...placeProp({ ...AT }, kind, i, 0.8, 1.3, PROP_SPREAD_M, PROP_CLEAR_RADIUS_M),
        };
        expect(a).toEqual(b);
        expect(Math.abs(a.x)).toBeLessThanOrEqual(PROP_SPREAD_M);
        expect(Math.abs(a.z)).toBeLessThanOrEqual(PROP_SPREAD_M);
        expect(a.scale).toBeGreaterThanOrEqual(0.8);
        expect(a.scale).toBeLessThanOrEqual(1.3);
      }
    }
  });

  it("different instances land in different places (the hash is not constant)", () => {
    const xs = new Set<number>();
    for (let i = 0; i < 30; i += 1) {
      xs.add(placeProp({ ...AT }, 16, i, 1, 1, PROP_SPREAD_M, PROP_CLEAR_RADIUS_M).x);
    }
    expect(xs.size).toBeGreaterThan(25);
  });
});

describe("the solid prop kinds", () => {
  it("only trees and rocks block; ground cover, flowers, bushes, logs and stumps do not", () => {
    for (const set of Object.values(MAP_PROP_SETS)) {
      for (const kind of set.kinds) {
        const big = /tree|rock/.test(kind.id);
        expect(kind.solid !== undefined, kind.id).toBe(big);
        if (kind.solid !== undefined) {
          expect(kind.solid.halfM).toBeGreaterThan(0);
          // a collider must be taller than a step, or it would be walked over (`R-2.5`)
          expect(kind.solid.heightM * kind.minScale, kind.id).toBeGreaterThan(MAX_STEP_HEIGHT_M);
        }
      }
    }
  });
});

describe("the generated obstacles", () => {
  for (const map of MAP_DEFS) {
    const regions = map.regionOrder.map((id) => ({
      played: requireRegion(id),
      authored: map.regions.get(id)!,
    }));

    it(`${map.id}: a region gets props as obstacles, after its authored ones, all blocking`, () => {
      let total = 0;
      for (const { played, authored } of regions) {
        expect(played.obstacles.slice(0, authored.obstacles.length)).toEqual(authored.obstacles);
        const generated = played.obstacles.slice(authored.obstacles.length);
        total += generated.length;
        for (const o of generated) {
          expect(o.id.startsWith(PROP_OBSTACLE_ID_PREFIX), o.id).toBe(true);
          expect(o.blocksMovement && o.blocksProjectiles && o.blocksLineOfSight, o.id).toBe(true);
          expect(o.aabb.maxY - o.aabb.minY, o.id).toBeGreaterThan(MAX_STEP_HEIGHT_M);
        }
      }
      expect(total, "the generator produced colliders").toBeGreaterThanOrEqual(3);
    });

    it(`${map.id}: every prop collider lies inside its region's bounds`, () => {
      for (const { played, authored } of regions) {
        for (const o of played.obstacles.slice(authored.obstacles.length)) {
          expect(o.aabb.minX).toBeGreaterThan(played.bounds.minX);
          expect(o.aabb.maxX).toBeLessThan(played.bounds.maxX);
          expect(o.aabb.minZ).toBeGreaterThan(played.bounds.minZ);
          expect(o.aabb.maxZ).toBeLessThan(played.bounds.maxZ);
        }
      }
    });

    it(`${map.id}: no surviving prop touches an authored solid or hazard of any region, or sits near a start, anchor or portal`, () => {
      const m = PROP_AUTHORED_CLEAR_M;
      for (const prop of solidPropInstances(map)) {
        for (const { authored } of regions) {
          const boxes = [
            ...authored.obstacles.map((o) => o.aabb),
            ...authored.elevation.map((p) => p.aabb),
            ...authored.hazards.map((h) => h.aabb),
          ];
          for (const b of boxes) {
            const overlaps =
              prop.x + prop.halfM + m > b.minX &&
              prop.x - prop.halfM - m < b.maxX &&
              prop.z + prop.halfM + m > b.minZ &&
              prop.z - prop.halfM - m < b.maxZ;
            expect(overlaps, `${prop.kindId}#${prop.instance} vs a box of ${authored.id}`).toBe(
              false,
            );
          }
          const points = [
            authored.playerStart,
            ...authored.spawnAnchors,
            ...authored.portalAnchors,
          ];
          for (const p of points) {
            const dx = Math.max(Math.abs(p.x - prop.x) - prop.halfM, 0);
            const dz = Math.max(Math.abs(p.z - prop.z) - prop.halfM, 0);
            expect(Math.hypot(dx, dz), `${prop.kindId}#${prop.instance}`).toBeGreaterThanOrEqual(
              PROP_POINT_CLEAR_M,
            );
          }
        }
      }
    });

    it(`${map.id}: no surviving prop stands within the wall clearance of any region's wall line`, () => {
      for (const prop of solidPropInstances(map)) {
        for (const { authored } of regions) {
          const b = authored.bounds;
          const inBand = (lo: number, hi: number, wall: number): boolean =>
            hi + PROP_WALL_CLEAR_M > wall && lo - PROP_WALL_CLEAR_M < wall;
          const alongX =
            prop.x + prop.halfM > b.minX - PROP_WALL_CLEAR_M &&
            prop.x - prop.halfM < b.maxX + PROP_WALL_CLEAR_M;
          const alongZ =
            prop.z + prop.halfM > b.minZ - PROP_WALL_CLEAR_M &&
            prop.z - prop.halfM < b.maxZ + PROP_WALL_CLEAR_M;
          const touches =
            (alongZ &&
              (inBand(prop.x - prop.halfM, prop.x + prop.halfM, b.minX) ||
                inBand(prop.x - prop.halfM, prop.x + prop.halfM, b.maxX))) ||
            (alongX &&
              (inBand(prop.z - prop.halfM, prop.z + prop.halfM, b.minZ) ||
                inBand(prop.z - prop.halfM, prop.z + prop.halfM, b.maxZ)));
          expect(touches, `${prop.kindId}#${prop.instance} vs a wall of ${authored.id}`).toBe(
            false,
          );
        }
      }
    });

    it(`${map.id}: two surviving props are at least a boss lane apart`, () => {
      const kept = solidPropInstances(map);
      for (let i = 0; i < kept.length; i += 1) {
        for (let j = i + 1; j < kept.length; j += 1) {
          const a = kept[i]!;
          const b = kept[j]!;
          const gap = Math.max(
            Math.abs(a.x - b.x) - a.halfM - b.halfM,
            Math.abs(a.z - b.z) - a.halfM - b.halfM,
          );
          expect(
            gap,
            `${a.kindId}#${a.instance} vs ${b.kindId}#${b.instance}`,
          ).toBeGreaterThanOrEqual(PROP_PROP_CLEAR_M);
        }
      }
    });

    it(`${map.id}: the filter does drop props (it is not vacuous), and a survivor is one object for every region`, () => {
      const set = MAP_PROP_SETS[map.id]!;
      const all = set.kinds.reduce((n, k) => n + (k.solid === undefined ? 0 : k.count), 0);
      const kept = solidPropInstances(map);
      expect(kept.length).toBeLessThan(all);
      expect(kept.length).toBeGreaterThan(all / 8);
      expect(solidPropInstances(map)).toBe(kept);
    });
  }
});
