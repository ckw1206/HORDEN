/**
 * D-651 / R-23.12 — a drop is placed on walkable ground: it slides off an obstacle instead of
 * landing inside it, stays inside the arena and rides up onto a platform under it.
 */
import { describe, expect, it } from "vitest";
import { createRngStreams } from "@/core/rng";
import { createLootState, dropRoundClearLoot, type LootWorld } from "@/sim/loot";
import { requireRegion } from "@/content/maps";
import type { GameEvent } from "@/core/events";

type MutableWorld = { -readonly [K in keyof LootWorld]: LootWorld[K] };

function world(seed: number, x: number, z: number, withRegion: boolean): MutableWorld {
  const streams = createRngStreams(seed);
  return {
    tick: 1,
    loot: createLootState(),
    rng: { STREAM_GEAR: streams.STREAM_GEAR, STREAM_FIND: streams.STREAM_FIND },
    playerClass: { classId: "mage" },
    difficultySetting: "normal",
    ...(withRegion ? { stage: { regionId: "region_verdant_outer" } } : {}),
    round: { roundIndex: 3 },
    progression: {
      playerX: x,
      playerZ: z,
      orbs: [],
      challenge: { rewardMult: 1 },
      goldRewardRemainder: 0,
    },
  };
}

const sink = { emit: (_e: GameEvent): void => undefined };
const region = requireRegion("region_verdant_outer");
const rock = region.obstacles.find((o) => o.id === "rock_outer_01")!.aabb;
const inside = (x: number, z: number): boolean =>
  x > rock.minX && x < rock.maxX && z > rock.minZ && z < rock.maxZ;

/** The player stands right against the rock's east face, so a scatter often points into it. */
const PX = rock.maxX + 0.4;
const PZ = (rock.minZ + rock.maxZ) / 2;

describe("D-651 loot lands on walkable ground", () => {
  it("never puts a round-clear drop inside an obstacle", () => {
    let total = 0;
    for (let seed = 1; seed <= 80; seed += 1) {
      const w = world(seed, PX, PZ, true);
      dropRoundClearLoot(w, sink);
      for (const p of w.loot.pickups) {
        total += 1;
        expect(inside(p.x, p.z)).toBe(false);
      }
    }
    expect(total).toBeGreaterThan(80);
  });

  it("without a region the same drops can land inside the rock (the check bites)", () => {
    let insideCount = 0;
    for (let seed = 1; seed <= 80; seed += 1) {
      const w = world(seed, PX, PZ, false);
      dropRoundClearLoot(w, sink);
      for (const p of w.loot.pickups) if (inside(p.x, p.z)) insideCount += 1;
    }
    expect(insideCount).toBeGreaterThan(0);
  });

  it("keeps a drop inside the arena bounds", () => {
    const b = region.bounds;
    for (let seed = 1; seed <= 40; seed += 1) {
      const w = world(seed, b.maxX - 0.2, b.maxZ - 0.2, true);
      dropRoundClearLoot(w, sink);
      for (const p of w.loot.pickups) {
        expect(p.x).toBeLessThanOrEqual(b.maxX);
        expect(p.z).toBeLessThanOrEqual(b.maxZ);
      }
    }
  });

  it("lifts a drop onto the platform under it", () => {
    const plat = region.elevation.find((p) => !p.isRamp)!;
    const cx = (plat.aabb.minX + plat.aabb.maxX) / 2;
    const cz = (plat.aabb.minZ + plat.aabb.maxZ) / 2;
    const w = world(5, cx, cz, true);
    dropRoundClearLoot(w, sink);
    expect(w.loot.pickups.length).toBeGreaterThan(0);
    for (const p of w.loot.pickups) expect(p.y).toBeCloseTo(plat.aabb.maxY, 5);
  });
});
