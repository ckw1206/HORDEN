/**
 * `R-27.8`, `DECISIONS.md` D-554: the props of every map leave every walkable route open, keep off
 * spawns, portals, starts and hazards, and stay inside their caps. Each test would fail if the
 * filter were loosened or the validator deleted.
 */

import { describe, expect, it } from "vitest";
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

/** The largest boss's capsule radius (`R-12`): a lane this wide each side must stay open. */
const BOSS_RADIUS_M = 2;
const CELL_M = 1;

/** Cells of `region` a body of `radiusM` cannot stand in because of `obstacles`. */
function blockedGrid(region: RegionDef, obstacles: readonly ObstacleDef[], radiusM: number) {
  const b = region.bounds;
  const w = Math.round((b.maxX - b.minX) / CELL_M);
  const h = Math.round((b.maxZ - b.minZ) / CELL_M);
  const blocked = new Uint8Array(w * h);
  for (let j = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1) {
      const x = b.minX + (i + 0.5) * CELL_M;
      const z = b.minZ + (j + 0.5) * CELL_M;
      // the wall: a body's centre stays a radius inside it
      let hit =
        x < b.minX + radiusM ||
        x > b.maxX - radiusM ||
        z < b.minZ + radiusM ||
        z > b.maxZ - radiusM;
      for (let k = 0; k < obstacles.length && !hit; k += 1) {
        const o = obstacles[k]!;
        if (!o.blocksMovement || o.aabb.maxY - o.aabb.minY <= MAX_STEP_HEIGHT_M) continue;
        hit =
          x > o.aabb.minX - radiusM &&
          x < o.aabb.maxX + radiusM &&
          z > o.aabb.minZ - radiusM &&
          z < o.aabb.maxZ + radiusM;
      }
      blocked[j * w + i] = hit ? 1 : 0;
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
  const before = blockedGrid(authored, base, BOSS_RADIUS_M);
  const after = blockedGrid(authored, [...base, ...extra], BOSS_RADIUS_M);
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
        const before = blockedGrid(authored, authored.obstacles, BOSS_RADIUS_M);
        const after = blockedGrid(authored, played.obstacles, BOSS_RADIUS_M);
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
      aabb: { minX: -70, maxX: 70, minY: 0, maxY: 3, minZ: 20, maxZ: 21 },
      blocksLineOfSight: true,
      blocksProjectiles: true,
      blocksMovement: true,
    };
    expect(cutRoutes(authored, authored.obstacles, [wall])).toBeGreaterThan(100);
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
    ).toBeGreaterThan(50);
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
