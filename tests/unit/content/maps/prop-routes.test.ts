/**
 * `R-27.8`, `DECISIONS.md` D-554: the props of every map leave every walkable route open, keep off
 * spawns, portals, starts and hazards, and stay inside their caps. Each test would fail if the
 * filter were loosened or the validator deleted.
 */

import { describe, expect, it } from "vitest";
import { BOSS_DEFS } from "@/content/bosses";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";
import {
  MAP_DEFS,
  MAP_PROP_SETS,
  PROP_AUTHORED_CLEAR_M,
  PROP_DECOR_INSTANCES_MAX,
  PROP_OBSTACLE_ID_PREFIX,
  PROP_PROP_CLEAR_M,
  decorPropInstances,
  requireRegion,
  solidPropInstances,
  validateDecorProps,
  validateSolidProps,
  type DecorProp,
  type RegionDef,
  type SolidProp,
} from "@/content/maps";
import type { ObstacleDef } from "@/content/maps/verdant_wilds";
import { NATURE_PROPS, natureDrawCalls, natureTriangles } from "@/render/models";
import { MODEL_PROP_DRAWS_MAX } from "@/render/models/joints";

/**
 * The rulebook's lane (`R-27.8`, `PROP_PROP_CLEAR_M`): the gap kept between two big props, and
 * between a big prop and an authored solid, platform, hazard or wall. Literal on purpose: this test
 * is the independent check that the generated placements honour the rulebook, so it never reads the
 * filter's own constants (`tests/unit/rule-values.test.ts` pins those to the same literals).
 */
const LANE_M = 4.5;
/** The gap kept between a big prop and a player start, spawn anchor or portal anchor (`R-27.8`). */
const POINT_CLEAR_M = 4;
/** The largest boss capsule radius in content (`R-12`): a boss walks every lane this wide. */
const BOSS_RADIUS_M = Math.max(...BOSS_DEFS.map((b) => b.capsule.radius));
const CELL_M = 0.25;
/**
 * The radius of the body the flood fill walks: half the lane, less a cell, so a lane exactly
 * {@link LANE_M} wide keeps a strip of free cells while any gap narrower than a boss closes.
 */
const FILL_RADIUS_M = LANE_M / 2 - CELL_M;

/** Cells of `region` a body of `radiusM` cannot stand in because of `obstacles`. */
function blockedGrid(region: RegionDef, obstacles: readonly ObstacleDef[], radiusM: number) {
  const b = region.bounds;
  const w = Math.round((b.maxX - b.minX) / CELL_M);
  const h = Math.round((b.maxZ - b.minZ) / CELL_M);
  const blocked = new Uint8Array(w * h);
  const cx = (i: number): number => b.minX + (i + 0.5) * CELL_M;
  const cz = (j: number): number => b.minZ + (j + 0.5) * CELL_M;
  for (let j = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1) {
      // the wall: a body's centre stays a radius inside it
      if (
        cx(i) < b.minX + radiusM ||
        cx(i) > b.maxX - radiusM ||
        cz(j) < b.minZ + radiusM ||
        cz(j) > b.maxZ - radiusM
      ) {
        blocked[j * w + i] = 1;
      }
    }
  }
  for (const o of obstacles) {
    if (!o.blocksMovement || o.aabb.maxY - o.aabb.minY <= MAX_STEP_HEIGHT_M) continue;
    const i0 = Math.max(0, Math.floor((o.aabb.minX - radiusM - b.minX) / CELL_M));
    const i1 = Math.min(w - 1, Math.ceil((o.aabb.maxX + radiusM - b.minX) / CELL_M));
    const j0 = Math.max(0, Math.floor((o.aabb.minZ - radiusM - b.minZ) / CELL_M));
    const j1 = Math.min(h - 1, Math.ceil((o.aabb.maxZ + radiusM - b.minZ) / CELL_M));
    for (let j = j0; j <= j1; j += 1) {
      for (let i = i0; i <= i1; i += 1) {
        if (
          cx(i) > o.aabb.minX - radiusM &&
          cx(i) < o.aabb.maxX + radiusM &&
          cz(j) > o.aabb.minZ - radiusM &&
          cz(j) < o.aabb.maxZ + radiusM
        ) {
          blocked[j * w + i] = 1;
        }
      }
    }
  }
  return { blocked, w, h, minX: b.minX, minZ: b.minZ };
}

/** The cells reachable from `(sx, sz)` over free cells, four-connected. */
function reach(g: ReturnType<typeof blockedGrid>, sx: number, sz: number): Uint8Array {
  const seen = new Uint8Array(g.w * g.h);
  const i0 = Math.floor((sx - g.minX) / CELL_M);
  const j0 = Math.floor((sz - g.minZ) / CELL_M);
  const stack = [j0 * g.w + i0];
  while (stack.length > 0) {
    const c = stack.pop()!;
    if (seen[c] === 1 || g.blocked[c] === 1) continue;
    seen[c] = 1;
    const i = c % g.w;
    const j = (c - i) / g.w;
    if (i > 0) stack.push(c - 1);
    if (i < g.w - 1) stack.push(c + 1);
    if (j > 0) stack.push(c - g.w);
    if (j < g.h - 1) stack.push(c + g.w);
  }
  return seen;
}

/**
 * Cells a boss-sized body could reach from the start before `extra` and cannot after, outside the
 * lane the extra obstacles themselves close: a route the extra obstacles cut.
 */
function cutRoutes(
  authored: RegionDef,
  base: readonly ObstacleDef[],
  extra: readonly ObstacleDef[],
): number {
  const before = blockedGrid(authored, base, FILL_RADIUS_M);
  const after = blockedGrid(authored, [...base, ...extra], FILL_RADIUS_M);
  const from = reach(before, authored.playerStart.x, authored.playerStart.z);
  const to = reach(after, authored.playerStart.x, authored.playerStart.z);
  let cut = 0;
  for (let c = 0; c < from.length; c += 1) {
    if (from[c] === 1 && to[c] === 0 && after.blocked[c] === 0) cut += 1;
  }
  return cut;
}

describe("R-27.8: the props leave every route open", () => {
  for (const map of MAP_DEFS) {
    for (const id of map.regionOrder) {
      const authored = map.regions.get(id)!;
      const played = requireRegion(id);
      const generated = played.obstacles.slice(authored.obstacles.length);

      it(`${id}: no cell a boss-sized body reached before is cut off by a prop`, () => {
        expect(generated.length, "the region has props to check").toBeGreaterThan(0);
        expect(cutRoutes(authored, authored.obstacles, generated)).toBe(0);
      });

      it(`${id}: every spawn anchor and portal anchor that was reachable still is`, () => {
        const before = blockedGrid(authored, authored.obstacles, FILL_RADIUS_M);
        const after = blockedGrid(authored, played.obstacles, FILL_RADIUS_M);
        const from = reach(before, authored.playerStart.x, authored.playerStart.z);
        const to = reach(after, authored.playerStart.x, authored.playerStart.z);
        const at = (g: typeof before, x: number, z: number): number =>
          Math.floor((z - g.minZ) / CELL_M) * g.w + Math.floor((x - g.minX) / CELL_M);
        for (const p of [...authored.spawnAnchors, ...authored.portalAnchors]) {
          if (from[at(before, p.x, p.z)] === 1) {
            expect(to[at(after, p.x, p.z)], `(${p.x}, ${p.z})`).toBe(1);
          }
        }
      });

      it(`${id}: a prop never stands on a hazard, a start, a spawn anchor or a portal anchor`, () => {
        const points = [authored.playerStart, ...authored.spawnAnchors, ...authored.portalAnchors];
        for (const o of generated) {
          expect(o.id.startsWith(PROP_OBSTACLE_ID_PREFIX)).toBe(true);
          for (const h of authored.hazards) {
            expect(
              o.aabb.maxX + PROP_AUTHORED_CLEAR_M > h.aabb.minX &&
                o.aabb.minX - PROP_AUTHORED_CLEAR_M < h.aabb.maxX &&
                o.aabb.maxZ + PROP_AUTHORED_CLEAR_M > h.aabb.minZ &&
                o.aabb.minZ - PROP_AUTHORED_CLEAR_M < h.aabb.maxZ,
              `${o.id} vs a hazard of ${id}`,
            ).toBe(false);
          }
          for (const p of points) {
            const inside =
              p.x > o.aabb.minX && p.x < o.aabb.maxX && p.z > o.aabb.minZ && p.z < o.aabb.maxZ;
            expect(inside, `${o.id} covers (${p.x}, ${p.z})`).toBe(false);
          }
        }
      });
    }
  }

  it("control: a prop-sized wall across the arena is a cut route, so the checks can fail", () => {
    const authored = MAP_DEFS[0]!.regions.get(MAP_DEFS[0]!.regionOrder[0]!)!;
    const wall: ObstacleDef = {
      id: "prop_probe_wall",
      aabb: { minX: -120, maxX: 120, minY: 0, maxY: 3, minZ: 20, maxZ: 21 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    };
    expect(cutRoutes(authored, authored.obstacles, [wall])).toBeGreaterThan(
      100 / (CELL_M * CELL_M),
    );
  });

  it("control: two props closer than a boss lane pinch a corridor shut", () => {
    const authored = MAP_DEFS[0]!.regions.get(MAP_DEFS[0]!.regionOrder[0]!)!;
    // two 1-m trunks 3 m apart (clear gap 2 m) between the wall's lane and a closed box
    const trunk = (x: number): ObstacleDef => ({
      id: `prop_probe_${x}`,
      aabb: { minX: x - 0.5, maxX: x + 0.5, minY: 0, maxY: 3, minZ: -2, maxZ: -1 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    });
    const plug: ObstacleDef = {
      id: "wall_probe",
      aabb: { minX: -70, maxX: -3.5, minY: 0, maxY: 3, minZ: -2, maxZ: -1 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    };
    const closed = [
      plug,
      { ...plug, id: "wall_probe_r", aabb: { ...plug.aabb, minX: 3.5, maxX: 70 } },
    ];
    expect(
      cutRoutes(authored, [...authored.obstacles, ...closed], [trunk(-1.5), trunk(1.5)]),
    ).toBeGreaterThan(50 / (CELL_M * CELL_M));
  });
});

interface Box {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** The shortest distance between two axis-aligned boxes in the ground plane; 0 when they touch or overlap. */
function boxGap(a: Box, b: Box): number {
  return Math.hypot(
    Math.max(a.minX - b.maxX, b.minX - a.maxX, 0),
    Math.max(a.minZ - b.maxZ, b.minZ - a.maxZ, 0),
  );
}

describe("R-27.8: the generated placements keep the rulebook gaps (measured from the obstacles the sim gets)", () => {
  it("the lane is the largest boss's diameter plus half a metre (the table row's own derivation)", () => {
    expect(BOSS_RADIUS_M).toBe(2);
    expect(2 * BOSS_RADIUS_M + 0.5).toBe(LANE_M);
  });

  for (const map of MAP_DEFS) {
    const regions = map.regionOrder.map((id) => map.regions.get(id)!);
    for (const region of regions) {
      const played = requireRegion(region.id);
      const props = played.obstacles.slice(region.obstacles.length);

      it(`${region.id}: no two props are closer than the lane, and no prop is closer to authored geometry or a wall`, () => {
        expect(props.length, "the region has props to measure").toBeGreaterThan(0);
        let minPropGap = Infinity;
        for (let i = 0; i < props.length; i += 1) {
          for (let j = i + 1; j < props.length; j += 1) {
            minPropGap = Math.min(minPropGap, boxGap(props[i]!.aabb, props[j]!.aabb));
          }
        }
        expect(minPropGap, "smallest gap between two props").toBeGreaterThanOrEqual(LANE_M - 1e-9);

        // the filter is per map: every region's authored solids, platforms, ramps and hazards count
        let minAuthoredGap = Infinity;
        let minWallGap = Infinity;
        for (const p of props) {
          for (const r of regions) {
            for (const o of r.obstacles)
              minAuthoredGap = Math.min(minAuthoredGap, boxGap(p.aabb, o.aabb));
            for (const e of r.elevation)
              minAuthoredGap = Math.min(minAuthoredGap, boxGap(p.aabb, e.aabb));
            for (const h of r.hazards)
              minAuthoredGap = Math.min(minAuthoredGap, boxGap(p.aabb, h.aabb));
            const w = r.bounds;
            for (const wall of [
              { ...w, maxX: w.minX },
              { ...w, minX: w.maxX },
              { ...w, maxZ: w.minZ },
              { ...w, minZ: w.maxZ },
            ]) {
              minWallGap = Math.min(minWallGap, boxGap(p.aabb, wall));
            }
          }
        }
        expect(minAuthoredGap, "smallest gap to authored geometry").toBeGreaterThanOrEqual(
          LANE_M - 1e-9,
        );
        expect(
          minWallGap,
          "smallest gap to an arena wall line of any region",
        ).toBeGreaterThanOrEqual(LANE_M - 1e-9);
      });

      it(`${region.id}: no prop is closer than the point gap to a start, spawn anchor or portal anchor`, () => {
        let minPointGap = Infinity;
        for (const r of regions) {
          for (const pt of [r.playerStart, ...r.spawnAnchors, ...r.portalAnchors]) {
            for (const p of props) {
              minPointGap = Math.min(
                minPointGap,
                boxGap(p.aabb, { minX: pt.x, maxX: pt.x, minZ: pt.z, maxZ: pt.z }),
              );
            }
          }
        }
        expect(minPointGap).toBeGreaterThanOrEqual(POINT_CLEAR_M - 1e-9);
      });
    }
  }

  it("control: the measurement reports a gap narrower than the lane", () => {
    const a: Box = { minX: 0, maxX: 1, minZ: 0, maxZ: 1 };
    expect(boxGap(a, { minX: 5.5, maxX: 6.5, minZ: 0, maxZ: 1 })).toBe(LANE_M);
    expect(boxGap(a, { minX: 5.4, maxX: 6.4, minZ: 0, maxZ: 1 })).toBeLessThan(LANE_M);
    expect(boxGap(a, { minX: 4, maxX: 5, minZ: 4, maxZ: 5 })).toBeCloseTo(Math.hypot(3, 3), 12);
  });
});

describe("R-27.8: load-time validation names the file, the prop and the rule", () => {
  const map = MAP_DEFS[0]!;
  const solids = solidPropInstances(map);
  const decor = decorPropInstances(map);

  it("the shipped sets are valid", () => {
    for (const m of MAP_DEFS) {
      expect(validateSolidProps(m, solidPropInstances(m))).toEqual([]);
      expect(validateDecorProps(m, decorPropInstances(m), solidPropInstances(m))).toEqual([]);
    }
  });

  it("a big prop put on an authored obstacle is reported", () => {
    const box = [...map.regions.values()][0]!.obstacles[0]!.aabb;
    const bad: SolidProp = {
      ...solids[0]!,
      x: (box.minX + box.maxX) / 2,
      z: (box.minZ + box.maxZ) / 2,
    };
    const issues = validateSolidProps(map, [bad, ...solids.slice(1)]);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues[0]).toContain("content/maps/props.ts");
    expect(issues[0]).toContain(bad.kindId);
    expect(issues[0]).toContain("R-27.8");
  });

  it("two big props closer than PROP_PROP_CLEAR_M are reported", () => {
    const a = solids[0]!;
    const b: SolidProp = {
      ...solids[1]!,
      x: a.x + a.halfM + solids[1]!.halfM + PROP_PROP_CLEAR_M - 0.5,
      z: a.z,
    };
    expect(validateSolidProps(map, [a, b]).some((m) => m.includes("PROP_PROP_CLEAR_M"))).toBe(true);
  });

  it("more decorations than PROP_DECOR_INSTANCES_MAX are reported at load", () => {
    const one = decor[0]!;
    const over = Array.from({ length: PROP_DECOR_INSTANCES_MAX + 1 }, () => one);
    const issues = validateDecorProps(map, over, solids);
    expect(issues.some((m) => m.includes("PROP_DECOR_INSTANCES_MAX") && m.includes("R-27.8"))).toBe(
      true,
    );
    expect(
      validateDecorProps(map, over.slice(0, PROP_DECOR_INSTANCES_MAX), solids).some((m) =>
        m.includes("PROP_DECOR_INSTANCES_MAX"),
      ),
    ).toBe(false);
  });

  it("a decoration on a hazard, or outside the spread, is reported", () => {
    const hazard = [...map.regions.values()].find((r) => r.hazards.length > 0)!.hazards[0]!.aabb;
    const kind = MAP_PROP_SETS[map.id]!.kinds.findIndex((k) => k.solid === undefined);
    const onHazard: DecorProp = {
      kindIndex: kind,
      x: (hazard.minX + hazard.maxX) / 2,
      z: (hazard.minZ + hazard.maxZ) / 2,
      yaw: 0,
      scale: 1,
    };
    const outside: DecorProp = { ...onHazard, x: 500, z: 0 };
    const issues = validateDecorProps(map, [onHazard, outside], solids);
    expect(issues).toHaveLength(2);
    expect(issues[0]).toContain("PROP_DECOR_CLEAR_M");
    expect(issues[1]).toContain("PROP_DECOR_SPREAD_M");
    expect(issues.every((m) => m.includes("R-27.8") && m.includes("content/maps/props.ts"))).toBe(
      true,
    );
    expect(validateDecorProps(map, decor.slice(0, 5), solids)).toEqual([]);
  });
});

describe("R-27.8: caps", () => {
  for (const map of MAP_DEFS) {
    it(`${map.id}: decoration instances stay under PROP_DECOR_INSTANCES_MAX, draw calls under MODEL_PROP_DRAWS_MAX`, () => {
      const decor = decorPropInstances(map).length;
      expect(decor).toBeGreaterThan(300);
      expect(decor).toBeLessThanOrEqual(PROP_DECOR_INSTANCES_MAX);
      expect(natureDrawCalls(map.id)).toBeLessThanOrEqual(MODEL_PROP_DRAWS_MAX);
    });

    it(`${map.id}: the set's triangles stay within a fifth of the Low-tier triangle budget (13 §7.2)`, () => {
      expect(natureTriangles(map.id)).toBeGreaterThan(10_000);
      expect(natureTriangles(map.id)).toBeLessThanOrEqual(80_000);
    });

    it(`${map.id}: no kind is added (the set is still the committed models)`, () => {
      expect(NATURE_PROPS[map.id]!.length).toBe(MAP_PROP_SETS[map.id]!.kinds.length);
    });
  }
});
