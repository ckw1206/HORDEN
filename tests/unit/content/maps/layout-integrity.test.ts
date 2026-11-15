/**
 * Layout integrity of every shipped region: the points the sim places things at
 * are standable, and the whole floor is one connected walkable area.
 *
 * Clearance is the widest mobile capsule that walks the floor: the player's
 * (`R-2.7`) or the widest enemy archetype's (`R-11.2`), whichever is larger.
 * Two walkable grids, each the arena bounds minus a set of walls expanded by
 * that clearance (`R-2.4`, `R-11.15`):
 * - the enemy grid: movement-blocking obstacles only, since platforms and ramps
 *   are surfaces an enemy crosses (`07` §4.4, `DECISIONS.md` D-451);
 * - the player grid: the same walls, plus the player's footing (`R-2.5`): a cell
 *   joins its neighbour only when their ground heights differ by at most a step,
 *   so a platform's or a ramp's side is a wall and its top is reached up a ramp.
 *   A pocket sealed by platforms is caught. Jumping is not modelled, so the grid
 *   is stricter than the controller.
 */

import { describe, expect, it } from "vitest";
import { VERDANT_REGIONS, type RegionDef } from "@/content/maps/verdant_wilds";
import { ARCHETYPE_STATS } from "@/content/enemies";
import { PLAYER_CAPSULE_RADIUS_M } from "@/content/player";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";
import { sampleGroundHeight } from "@/sim/world";

/** Flood-fill cell size, metres. Finer than the thinnest authored obstacle. */
const CELL_M = 0.25;

function widestClearance(): number {
  let r = PLAYER_CAPSULE_RADIUS_M;
  for (const row of ARCHETYPE_STATS.values()) r = Math.max(r, row.capsule.radius);
  return r;
}

const CLEARANCE_M = widestClearance();

interface Wall {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** What an enemy walks against: movement-blocking obstacles only (D-451). */
function enemyWalls(region: RegionDef): Wall[] {
  return region.obstacles.filter((o) => o.blocksMovement).map((o) => ({ id: o.id, ...o.aabb }));
}

function blockedAt(
  region: RegionDef,
  x: number,
  z: number,
  r: number,
  walls = enemyWalls(region),
): string | null {
  const b = region.bounds;
  if (x < b.minX + r || x > b.maxX - r || z < b.minZ + r || z > b.maxZ - r) return "bounds";
  for (const a of walls) {
    if (x > a.minX - r && x < a.maxX + r && z > a.minZ - r && z < a.maxZ + r) return a.id;
  }
  return null;
}

interface Grid {
  readonly cols: number;
  readonly rows: number;
  readonly free: Uint8Array;
  readonly reached: Uint8Array;
}

function cellOf(region: RegionDef, x: number, z: number, cols: number): number {
  const c = Math.floor((x - region.bounds.minX) / CELL_M);
  const r = Math.floor((z - region.bounds.minZ) / CELL_M);
  return r * cols + c;
}

/**
 * Flood the free cells from `(x, z)`. With `footing`, a step between neighbours is
 * taken only if their ground heights differ by at most `MAX_STEP_HEIGHT_M` (the
 * player, `R-2.5`); without it, every free neighbour is reachable (an enemy, D-451).
 */
function floodFrom(region: RegionDef, x: number, z: number, footing = false): Grid {
  const walls = enemyWalls(region);
  const surface = {
    floorY: region.floorY,
    elevation: region.elevation.map((p) => ({ ...p.aabb, isRamp: p.isRamp, riseAxis: p.riseAxis })),
  };
  const b = region.bounds;
  const cols = Math.round((b.maxX - b.minX) / CELL_M);
  const rows = Math.round((b.maxZ - b.minZ) / CELL_M);
  const free = new Uint8Array(cols * rows);
  const height = new Float64Array(cols * rows);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const cx = b.minX + (c + 0.5) * CELL_M;
      const cz = b.minZ + (r + 0.5) * CELL_M;
      free[r * cols + c] = blockedAt(region, cx, cz, CLEARANCE_M, walls) === null ? 1 : 0;
      height[r * cols + c] = sampleGroundHeight(surface, cx, cz);
    }
  }
  const reached = new Uint8Array(cols * rows);
  const queue = new Int32Array(cols * rows);
  let head = 0;
  let tail = 0;
  const start = cellOf(region, x, z, cols);
  if (free[start] === 1) {
    reached[start] = 1;
    queue[tail++] = start;
  }
  while (head < tail) {
    const i = queue[head++] as number;
    const c = i % cols;
    const r = (i - c) / cols;
    const next = [
      c > 0 ? i - 1 : -1,
      c < cols - 1 ? i + 1 : -1,
      r > 0 ? i - cols : -1,
      r < rows - 1 ? i + cols : -1,
    ];
    for (const n of next) {
      if (n < 0 || free[n] !== 1 || reached[n] === 1) continue;
      if (footing && Math.abs((height[n] as number) - (height[i] as number)) > MAX_STEP_HEIGHT_M) {
        continue;
      }
      reached[n] = 1;
      queue[tail++] = n;
    }
  }
  return { cols, rows, free, reached };
}

function placedPoints(region: RegionDef): { label: string; x: number; z: number }[] {
  return [
    { label: "playerStart", x: region.playerStart.x, z: region.playerStart.z },
    ...region.spawnAnchors.map((p, i) => ({ label: `spawnAnchors[${i}]`, x: p.x, z: p.z })),
    ...region.portalAnchors.map((p, i) => ({ label: `portalAnchors[${i}]`, x: p.x, z: p.z })),
  ];
}

describe("map layout integrity — every shipped region", () => {
  it("R-2.7/R-11.2: the clearance is the widest walking capsule", () => {
    expect(CLEARANCE_M).toBeGreaterThanOrEqual(PLAYER_CAPSULE_RADIUS_M);
  });

  for (const region of VERDANT_REGIONS) {
    describe(region.id, () => {
      it("R-11.15/R-2.4: playerStart, spawn and portal anchors are clear of every blocker and the walls", () => {
        const bad = placedPoints(region)
          .map((p) => ({ ...p, by: blockedAt(region, p.x, p.z, CLEARANCE_M) }))
          .filter((p) => p.by !== null)
          .map((p) => `${p.label} (${p.x}, ${p.z}) inside ${p.by}`);
        expect(bad).toEqual([]);
      });

      it("R-13.2/R-2.5: every placed point is reachable on foot by the player from playerStart (no soft-lock)", () => {
        const g = floodFrom(region, region.playerStart.x, region.playerStart.z, true);
        const unreached = placedPoints(region)
          .filter((p) => g.reached[cellOf(region, p.x, p.z, g.cols)] !== 1)
          .map((p) => p.label);
        expect(unreached).toEqual([]);
      });

      it("07 §4.4: the enemy-walkable floor is one connected area (no sealed pocket)", () => {
        const g = floodFrom(region, region.playerStart.x, region.playerStart.z);
        let free = 0;
        let reached = 0;
        for (let i = 0; i < g.free.length; i += 1) {
          free += g.free[i] as number;
          reached += g.reached[i] as number;
        }
        expect(free).toBeGreaterThan(0);
        expect(reached).toBe(free);
      });

      it("07 §4.4: no obstacle footprint overlaps a ramp or another obstacle", () => {
        const ramps = region.elevation.filter((p) => p.isRamp);
        const boxes = [
          ...ramps.map((p) => ({ id: p.id, a: p.aabb })),
          ...region.obstacles.map((o) => ({ id: o.id, a: o.aabb })),
        ];
        const overlaps: string[] = [];
        for (let i = ramps.length; i < boxes.length; i += 1) {
          for (let j = 0; j < i; j += 1) {
            const p = boxes[i]!.a;
            const q = boxes[j]!.a;
            if (p.minX < q.maxX && p.maxX > q.minX && p.minZ < q.maxZ && p.maxZ > q.minZ) {
              overlaps.push(`${boxes[i]!.id} × ${boxes[j]!.id}`);
            }
          }
        }
        expect(overlaps).toEqual([]);
      });

      it("07 §4.4: every raised platform has a ramp whose high edge meets its top", () => {
        const ramps = region.elevation.filter((p) => p.isRamp);
        const orphans = region.elevation
          .filter((p) => !p.isRamp && p.aabb.maxY > MAX_STEP_HEIGHT_M)
          .filter(
            (plat) =>
              !ramps.some((ramp) => {
                const a = ramp.aabb;
                const p = plat.aabb;
                if (a.maxY !== p.maxY) return false;
                // The high edge is the ramp face on its rise side.
                const hx = ramp.riseAxis === "+x" ? a.maxX : ramp.riseAxis === "-x" ? a.minX : null;
                const hz = ramp.riseAxis === "+z" ? a.maxZ : ramp.riseAxis === "-z" ? a.minZ : null;
                if (hx !== null)
                  return hx >= p.minX && hx <= p.maxX && a.maxZ > p.minZ && a.minZ < p.maxZ;
                if (hz !== null)
                  return hz >= p.minZ && hz <= p.maxZ && a.maxX > p.minX && a.minX < p.maxX;
                return false;
              }),
          )
          .map((p) => p.id);
        expect(orphans).toEqual([]);
      });
    });
  }

  it("negative control: a spawn anchor moved inside an obstacle is caught", () => {
    const region = VERDANT_REGIONS[0] as RegionDef;
    const rock = region.obstacles.find((o) => o.blocksMovement) as RegionDef["obstacles"][number];
    const cx = (rock.aabb.minX + rock.aabb.maxX) / 2;
    const cz = (rock.aabb.minZ + rock.aabb.maxZ) / 2;
    expect(blockedAt(region, cx, cz, CLEARANCE_M)).toBe(rock.id);
  });

  it("negative control: a wall of obstacles across the arena seals a pocket", () => {
    const base = VERDANT_REGIONS[0] as RegionDef;
    const b = base.bounds;
    const sealed: RegionDef = {
      ...base,
      obstacles: [
        ...base.obstacles,
        {
          id: "test_wall",
          aabb: { minX: b.minX, maxX: b.maxX, minY: 0, maxY: 3, minZ: 60, maxZ: 61 },
          blocksLineOfSight: true,
          blocksProjectiles: true,
          blocksMovement: true,
        },
      ],
    };
    const g = floodFrom(sealed, sealed.playerStart.x, sealed.playerStart.z);
    let free = 0;
    let reached = 0;
    for (let i = 0; i < g.free.length; i += 1) {
      free += g.free[i] as number;
      reached += g.reached[i] as number;
    }
    expect(reached).toBeLessThan(free);
  });

  it("negative control: platforms ringing a portal anchor soft-lock the player but not an enemy", () => {
    const base = VERDANT_REGIONS[0] as RegionDef;
    const p = base.portalAnchors[0] as RegionDef["portalAnchors"][number];
    const plat = (id: string, minX: number, maxX: number, minZ: number, maxZ: number) => ({
      id,
      aabb: { minX, maxX, minY: 0, maxY: 2, minZ, maxZ },
      isRamp: false,
      enemyReachable: true,
    });
    const sealed = {
      ...base,
      // The ring alone, so no authored ramp can bridge onto it.
      elevation: [
        plat("t_n", p.x - 4, p.x + 4, p.z + 3, p.z + 4),
        plat("t_s", p.x - 4, p.x + 4, p.z - 4, p.z - 3),
        plat("t_e", p.x + 3, p.x + 4, p.z - 3, p.z + 3),
        plat("t_w", p.x - 4, p.x - 3, p.z - 3, p.z + 3),
      ],
    } as RegionDef;
    const reach = (footing: boolean) =>
      floodFrom(sealed, sealed.playerStart.x, sealed.playerStart.z, footing).reached[
        cellOf(sealed, p.x, p.z, Math.round((sealed.bounds.maxX - sealed.bounds.minX) / CELL_M))
      ];
    expect(reach(true)).toBe(0);
    expect(reach(false)).toBe(1);
  });
});
