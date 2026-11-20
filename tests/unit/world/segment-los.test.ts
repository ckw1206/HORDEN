/**
 * R-5.7, R-5.18, 07 §5.4: the grid line-of-sight query honours `blocksLineOfSight`, reads the
 * ray at its height, grazes a touched face, never counts a platform, and is a pure function of
 * its inputs.
 */
import { describe, expect, it } from "vitest";
import {
  StaticSet,
  segmentBlocked,
  segmentBlocksLineOfSight,
  solidsFor,
  staticSetFor,
  type StaticVolume,
} from "@/sim/world";
import { MAP_DEFS, requireRegion, type RegionKey } from "@/content/maps";
import { buildTargetingWorld } from "@/sim/systems/targeting-system";
import { createCandidateBuffer } from "@/sim/spatial";
import { PLAYER_CAPSULE_HEIGHT_M } from "@/content/player";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";

const BOUNDS = { minX: -50, maxX: 50, minZ: -50, maxZ: 50 };
const RAY_Y = PLAYER_CAPSULE_HEIGHT_M / 2;
const box = (over: Partial<StaticVolume> = {}): StaticVolume => ({
  minX: 10,
  maxX: 12,
  minY: 0,
  maxY: 3,
  minZ: -2,
  maxZ: 2,
  blocksLineOfSight: true,
  blocksProjectiles: true,
  ...over,
});
const setOf = (...v: StaticVolume[]): StaticSet => new StaticSet(BOUNDS, 6, v);

describe("segmentBlocksLineOfSight (R-5.18)", () => {
  it("R-5.18: is blocked by a flagged volume and clear of an unflagged one at the same place", () => {
    expect(segmentBlocksLineOfSight(setOf(box()), 0, 0, 20, 0, RAY_Y)).toBe(true);
    expect(
      segmentBlocksLineOfSight(setOf(box({ blocksLineOfSight: false })), 0, 0, 20, 0, RAY_Y),
    ).toBe(false);
  });

  it("R-5.18: reads the ray's height: a low step passes, a tall rock blocks, a high ledge passes", () => {
    expect(segmentBlocksLineOfSight(setOf(box({ maxY: 0.4 })), 0, 0, 20, 0, RAY_Y)).toBe(false);
    expect(segmentBlocksLineOfSight(setOf(box({ maxY: 2 })), 0, 0, 20, 0, RAY_Y)).toBe(true);
    expect(segmentBlocksLineOfSight(setOf(box({ minY: 2, maxY: 4 })), 0, 0, 20, 0, RAY_Y)).toBe(
      false,
    );
  });

  it("R-5.18: grazes a touched face, but a diagonal through a corner is blocked", () => {
    const s = setOf(box());
    expect(segmentBlocksLineOfSight(s, 0, 2, 20, 2, RAY_Y)).toBe(false); // along the +z face
    expect(segmentBlocksLineOfSight(s, 10, -5, 10, 5, RAY_Y)).toBe(false); // along the -x face
    expect(segmentBlocksLineOfSight(s, 9, -3, 13, 1, RAY_Y)).toBe(true); // through the corner
    expect(segmentBlocksLineOfSight(s, 0, 0, 9.9, 0, RAY_Y)).toBe(false); // stops short
  });

  it("R-5.18: stays clear when no static volume exists (platforms and ramps are not in the set)", () => {
    expect(segmentBlocksLineOfSight(setOf(), 0, 0, 20, 0, RAY_Y)).toBe(false);
  });

  it("R-5.18: is the same answer on every call and does not depend on call order", () => {
    const s = setOf(box(), box({ minZ: 10, maxZ: 12 }));
    const a = [
      segmentBlocksLineOfSight(s, 0, 0, 20, 0, RAY_Y),
      segmentBlocksLineOfSight(s, 0, 11, 20, 11, RAY_Y),
    ];
    const b = [
      segmentBlocksLineOfSight(s, 0, 11, 20, 11, RAY_Y),
      segmentBlocksLineOfSight(s, 0, 0, 20, 0, RAY_Y),
    ];
    expect(a).toEqual([true, true]);
    expect(b).toEqual([true, true]);
  });
});

/** Brute-force reference: every flagged volume, the slab test written out the long way. */
function brute(
  vs: readonly StaticVolume[],
  ax: number,
  az: number,
  bx: number,
  bz: number,
  y: number,
): boolean {
  for (const v of vs) {
    if (!v.blocksLineOfSight || !(v.minY < y && y < v.maxY)) continue;
    // Sample the segment finely; a hit is a point strictly inside the footprint.
    const dx = bx - ax;
    const dz = bz - az;
    let lo = 0;
    let hi = 1;
    let ok = true;
    for (const [from, d, mn, mx] of [
      [ax, dx, v.minX, v.maxX],
      [az, dz, v.minZ, v.maxZ],
    ] as const) {
      if (d === 0) {
        if (from <= mn || from >= mx) ok = false;
        continue;
      }
      const t0 = (mn - from) / d;
      const t1 = (mx - from) / d;
      lo = Math.max(lo, Math.min(t0, t1));
      hi = Math.min(hi, Math.max(t0, t1));
    }
    if (ok && lo < hi) return true;
  }
  return false;
}

describe("segmentBlocksLineOfSight against a brute-force scan (R-2.11, AGENTS.md §4)", () => {
  it("R-5.18: agrees on 1,000 seeded segments in every region of every map", () => {
    let state = 12345;
    const rand = (): number => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
    for (const map of MAP_DEFS) {
      for (const id of map.regions.keys()) {
        const region = requireRegion(id as RegionKey);
        const set = staticSetFor(region);
        const w = region.bounds.maxX - region.bounds.minX;
        const d = region.bounds.maxZ - region.bounds.minZ;
        let blocked = 0;
        for (let i = 0; i < 1000; i += 1) {
          const ax = region.bounds.minX + rand() * w;
          const az = region.bounds.minZ + rand() * d;
          const bx = ax + (rand() - 0.5) * 40;
          const bz = az + (rand() - 0.5) * 40;
          const got = segmentBlocksLineOfSight(set, ax, az, bx, bz, RAY_Y);
          if (got) blocked += 1;
          expect(got, `${id} #${i}`).toBe(brute(set.volumes, ax, az, bx, bz, RAY_Y));
        }
        // Control: a region with flagged volumes blocks some of the segments, so the parity is not vacuous.
        if (set.volumes.some((v) => v.blocksLineOfSight && v.minY < RAY_Y && RAY_Y < v.maxY)) {
          expect(blocked, `${id} blocks something`).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe("platforms see through (R-5.18, 07 §5.4)", () => {
  it("R-5.18: a ray through a platform's body is clear where the flag-blind solid scan called it blocked", () => {
    let checked = 0;
    for (const map of MAP_DEFS) {
      for (const id of map.regions.keys()) {
        const region = requireRegion(id as RegionKey);
        const set = staticSetFor(region);
        const solids = solidsFor(region);
        for (const p of region.elevation) {
          const a = p.aabb;
          if (p.isRamp || a.maxX - a.minX < 1 || a.maxZ - a.minZ < 1) continue;
          const z = (a.minZ + a.maxZ) / 2;
          const y = (a.minY + a.maxY) / 2;
          const clear = !set.volumes.some(
            (v) =>
              v.blocksLineOfSight &&
              v.minY < y &&
              y < v.maxY &&
              v.minX < a.maxX + 0.5 &&
              v.maxX > a.minX - 0.5 &&
              v.minZ < z &&
              v.maxZ > z,
          );
          if (!clear) continue;
          checked += 1;
          expect(
            segmentBlocked(solids, a.minX - 0.5, z, a.maxX + 0.5, z, y, 0),
            `${id} ${p.id} old`,
          ).toBe(true);
          expect(
            segmentBlocksLineOfSight(set, a.minX - 0.5, z, a.maxX + 0.5, z, y),
            `${id} ${p.id}`,
          ).toBe(false);
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("R-5.18: the targeting adapter sees through a platform and is stopped by a rock", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 7,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    });
    h.step(1);
    let platforms = 0;
    let rocks = 0;
    for (const map of MAP_DEFS) {
      for (const id of map.regions.keys()) {
        const region = requireRegion(id as RegionKey);
        h.sim.world.stage.regionId = id as never;
        const world = buildTargetingWorld(h.sim, createCandidateBuffer());
        const set = staticSetFor(region);
        for (const p of region.elevation) {
          const a = p.aabb;
          if (p.isRamp || a.maxX - a.minX < 1 || a.maxZ - a.minZ < 1) continue;
          const z = (a.minZ + a.maxZ) / 2;
          const y = (a.minY + a.maxY) / 2;
          const clear = !set.volumes.some(
            (v) =>
              v.blocksLineOfSight &&
              v.minY < y &&
              y < v.maxY &&
              v.minX < a.maxX + 0.5 &&
              v.maxX > a.minX - 0.5 &&
              v.minZ < z &&
              v.maxZ > z,
          );
          if (!clear) continue;
          platforms += 1;
          const from = { x: a.minX - 0.5, y: y - RAY_Y, z };
          const to = { x: a.maxX + 0.5, y: y - RAY_Y, z };
          expect(world.hasLineOfSight(from, to), `${id} ${p.id}`).toBe(true);
        }
        const rock = set.volumes.find((v) => v.blocksLineOfSight && v.minY <= 0 && v.maxY > 1);
        if (rock === undefined) continue;
        rocks += 1;
        const cz = (rock.minZ + rock.maxZ) / 2;
        const from = { x: rock.minX - 2, y: 0, z: cz };
        const to = { x: rock.maxX + 2, y: 0, z: cz };
        expect(world.hasLineOfSight(from, to), `${id} rock`).toBe(false);
      }
    }
    expect(platforms).toBeGreaterThan(0);
    expect(rocks).toBeGreaterThan(0);
  });
});
