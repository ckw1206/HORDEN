/**
 * A gate boss is never realised without a position (R-11.21, R-12.1, R-12.16, D-260).
 *
 * `bossSpawnAnchorFor` is the strict R-11.21 search and still returns `undefined` when no anchor
 * lies inside the window and outside the floor. `materialiseBossEntity` then takes
 * `bossFallbackAnchorFor`, so the `Transform` row (which puts the boss in the spatial grid and
 * makes it targetable) is always written.
 */

import { describe, expect, it } from "vitest";
import { BOSS_DEFS } from "@/content/bosses";
import { SPAWN_ANCHOR_MAX_M, SPAWN_MIN_PLAYER_DIST_M } from "@/content/balance";
import { requireRegion, type RegionDef } from "@/content/maps/verdant_wilds";
import { idx, type EntityHandle } from "@/core/ecs";
import {
  bossFallbackAnchorFor,
  bossSpawnAnchorFor,
  materialiseBossEntity,
} from "@/sim/spawn/boss-materialisation";

const REGION_3: RegionDef = requireRegion("region_rootheart_sanctum" as never);
const FINAL_BOSS = BOSS_DEFS.find((def) => def.isFinal)!;
const R = FINAL_BOSS.capsule.radius;

/** The position the stale carried-over portal position put the player at when region 3 loaded. */
const STALE = { x: -44.6, z: -44.6 };

function transformWorld() {
  const placed = new Map<number, { x: number; z: number }>();
  const world = {
    stores: {
      byName: {
        get(name: string): unknown {
          if (name === "Enemy") return { set: () => undefined };
          if (name === "Health") return { recordFor: () => ({ health: 0, maxHealth: 0 }) };
          if (name === "Transform") {
            return {
              place: (index: number, p: { x: number; z: number }) => {
                placed.set(index, { x: p.x, z: p.z });
              },
            };
          }
          return undefined;
        },
      },
    },
  };
  return { world, placed };
}

function materialise(region: RegionDef, x: number, z: number) {
  const rec = transformWorld();
  const hero = 5 as EntityHandle;
  const result = materialiseBossEntity(
    rec.world,
    hero,
    FINAL_BOSS,
    { fsm: { maxHealth: 100 } } as unknown as Parameters<typeof materialiseBossEntity>[3],
    region,
    x,
    z,
  );
  return { result, placed: rec.placed.get(idx(hero)) };
}

describe("boss spawn fallback (R-11.21, D-260)", () => {
  it("region 3 from the stale carried position: the strict search misses, the boss is still placed", () => {
    // Every region-3 anchor is just beyond the window from here.
    for (const a of REGION_3.spawnAnchors) {
      expect(Math.hypot(a.x - STALE.x, a.z - STALE.z)).toBeGreaterThan(SPAWN_ANCHOR_MAX_M);
    }
    expect(bossSpawnAnchorFor(REGION_3, STALE.x, STALE.z, R)).toBeUndefined();

    const { result, placed } = materialise(REGION_3, STALE.x, STALE.z);
    expect(result.transformRow).toBe(true);
    expect(placed).toBeDefined();
    const nearest = bossFallbackAnchorFor(REGION_3, STALE.x, STALE.z, R);
    expect(placed).toEqual(nearest);
  });

  it("the fallback keeps the floor: it picks the nearest anchor that clears it, at any distance", () => {
    const region = {
      ...REGION_3,
      spawnAnchors: [
        { x: 1, y: 0, z: 0 },
        { x: 100, y: 0, z: 0 },
        { x: 0, y: 0, z: 70 },
      ],
    } as unknown as RegionDef;
    expect(bossSpawnAnchorFor(region, 0, 0, R)).toBeUndefined();
    const picked = bossFallbackAnchorFor(region, 0, 0, R);
    expect(picked).toEqual({ x: 0, z: 70 });
    expect(Math.hypot(picked.x, picked.z)).toBeGreaterThanOrEqual(SPAWN_MIN_PLAYER_DIST_M);
  });

  it("when every anchor is inside the floor it takes the nearest anchor, not no position", () => {
    const region = {
      ...REGION_3,
      spawnAnchors: [
        { x: 5, y: 0, z: 0 },
        { x: 2, y: 0, z: 0 },
      ],
    } as unknown as RegionDef;
    expect(bossFallbackAnchorFor(region, 0, 0, R)).toEqual({ x: 2, z: 0 });
    expect(materialise(region, 0, 0).result.transformRow).toBe(true);
  });

  it("with no anchors it falls back to the arena centre, then playerStart", () => {
    const withArena = { ...REGION_3, spawnAnchors: [] } as unknown as RegionDef;
    const centre = REGION_3.bossArena!.arenaCenter;
    expect(bossFallbackAnchorFor(withArena, 9, 9, R)).toEqual({ x: centre.x, z: centre.z });

    const bare = { ...withArena, bossArena: undefined, playerStart: { x: 3, y: 0, z: 4 } };
    expect(bossFallbackAnchorFor(bare as unknown as RegionDef, 9, 9, R)).toEqual({ x: 3, z: 4 });
  });

  it("a tie resolves to the lower-ranked anchor, with no RNG", () => {
    const region = {
      ...REGION_3,
      spawnAnchors: [
        { x: 20, y: 0, z: 0 },
        { x: -20, y: 0, z: 0 },
      ],
    } as unknown as RegionDef;
    expect(bossFallbackAnchorFor(region, 0, 0, R)).toEqual({ x: 20, z: 0 });
  });
});
