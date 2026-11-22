/**
 * R-12.16 — a boss is placed only where its own capsule fits among the solids it collides with,
 * so it never starts wedged between two of them.
 *
 * The repro is Survival's arena (region 1 of the first map): with the player at (0, 30) the
 * nearest floor-clearing anchor is (0, 50), on the north platform. A Guardian placed there is
 * pushed out of the platform's north face into the 3 m gap between that face and the rock at
 * z 56, narrower than its 3.2 m body, and it never moves again. Each claim has a control: the
 * synthetic pocket really holds a boss, and an anchor that fits is still the one chosen.
 */

import { describe, expect, it } from "vitest";
import { BOSS_DEFS, type BossDef } from "@/content/bosses";
import { MAP_DEFS, loadRegion, requireRegion, type RegionDef } from "@/content/maps";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";
import { createBossFsmState, stepBossMovement, stopDistanceFor } from "@/sim/boss";
import type { BossMoveEnv, BossTransformView } from "@/sim/boss";
import { bossFallbackAnchorFor, bossSpawnAnchorFor } from "@/sim/spawn/boss-materialisation";
import { solidsFor } from "@/sim/world";

const OUTER = requireRegion("region_verdant_outer" as never);
const GUARDIAN = BOSS_DEFS.find((d) => d.id === "guardian_rootbeast")!;

/** Whether a capsule of `radius` at `(x, z)` overlaps a solid a boss collides with (D-529). */
function overlapsBossSolid(region: RegionDef, x: number, z: number, radius: number): boolean {
  const solids = solidsFor(region);
  for (let i = 0; i < solids.boxes.length; i += 1) {
    const b = solids.boxes[i]!;
    if (b.isRamp) continue;
    if (i >= region.elevation.length && b.maxY - solids.floorY <= MAX_STEP_HEIGHT_M) continue;
    const dx = Math.max(b.minX - x, 0, x - b.maxX);
    const dz = Math.max(b.minZ - z, 0, z - b.maxZ);
    if (dx * dx + dz * dz < radius * radius) return true;
  }
  return false;
}

function placed(region: RegionDef, def: BossDef, px: number, pz: number) {
  const r = def.capsule.radius;
  return bossSpawnAnchorFor(region, px, pz, r) ?? bossFallbackAnchorFor(region, px, pz, r);
}

/** Walk `def` from `start` toward `target` in the engine's world; the end and the ticks used. */
function walk(
  region: RegionDef,
  def: BossDef,
  start: { x: number; z: number },
  target: { x: number; z: number },
) {
  const env: BossMoveEnv = { solids: solidsFor(region), bounds: region.bounds, region };
  const pos = { ...start };
  const view: BossTransformView = {
    xzOf: (_i, out) => {
      out.x = pos.x;
      out.z = pos.z;
      return true;
    },
    moveTo: (_i, x, z) => {
      pos.x = x;
      pos.z = z;
    },
    setFacing: () => {},
  };
  const fsm = createBossFsmState(def, 1000);
  fsm.state = "ACTIVE";
  const reach = stopDistanceFor(def, 1);
  let t = 0;
  for (; t < 3000; t += 1) {
    if (Math.hypot(target.x - pos.x, target.z - pos.z) <= reach + 1e-6) break;
    stepBossMovement(view, 1, def, fsm, target.x, target.z, 1, env);
  }
  return { pos, reached: Math.hypot(target.x - pos.x, target.z - pos.z) <= reach + 1e-6 };
}

describe("R-12.16 — the Survival Guardian north of the player", () => {
  const player = { x: 0, z: 30 };

  it("R-12.16: is not placed on the north platform's anchor, where it cannot fit", () => {
    // Control: (0, 50) is the anchor the old search picks, and the Guardian does not fit there.
    expect(OUTER.spawnAnchors.some((a) => a.x === 0 && a.z === 50)).toBe(true);
    expect(overlapsBossSolid(OUTER, 0, 50, GUARDIAN.capsule.radius)).toBe(true);
    const p = placed(OUTER, GUARDIAN, player.x, player.z);
    expect(overlapsBossSolid(OUTER, p.x, p.z, GUARDIAN.capsule.radius)).toBe(false);
  });

  it("R-12.16: walks from where it is placed to the player", () => {
    const p = placed(OUTER, GUARDIAN, player.x, player.z);
    const end = walk(OUTER, GUARDIAN, p, player);
    expect(end.reached, `stuck at (${end.pos.x.toFixed(2)}, ${end.pos.z.toFixed(2)})`).toBe(true);
  });

  it("control: placed on the old anchor, the same walk is stuck in the gap", () => {
    const end = walk(OUTER, GUARDIAN, { x: 0, z: 50 }, player);
    expect(end.reached).toBe(false);
    expect(end.pos.z).toBeGreaterThan(53);
  });
});

describe("R-12.16 — an anchor between two obstacles closer than the boss's body", () => {
  // Two pillars 3 m apart at x 10 (gap z -1.5..1.5), narrower than the Guardian's 3.2 m.
  const pillar = (id: string, minZ: number, maxZ: number) => ({
    ...OUTER.obstacles[0]!,
    id,
    aabb: { minX: 8, maxX: 12, minY: 0, maxY: 3, minZ, maxZ },
  });
  const region = {
    ...OUTER,
    elevation: [],
    obstacles: [pillar("pocket_n", 1.5, 6), pillar("pocket_s", -6, -1.5)],
    spawnAnchors: [
      { x: 10, y: 0, z: 0 },
      { x: 0, y: 0, z: 25 },
    ],
  } as unknown as RegionDef;

  it("R-12.16: the strict search skips the pocket for the next anchor that fits", () => {
    // Control: the pocket is the nearer anchor and clears the floor.
    expect(Math.hypot(10 - -10, 0)).toBeLessThan(Math.hypot(0 - -10, 25));
    expect(overlapsBossSolid(region, 10, 0, GUARDIAN.capsule.radius)).toBe(true);
    expect(bossSpawnAnchorFor(region, -10, 0, GUARDIAN.capsule.radius)).toEqual({ x: 0, z: 25 });
  });

  it("R-12.16: the fallback skips it too", () => {
    expect(bossFallbackAnchorFor(region, -10, 0, GUARDIAN.capsule.radius)).toEqual({ x: 0, z: 25 });
  });

  it("control: a boss narrow enough to fit the pocket still takes it", () => {
    expect(bossSpawnAnchorFor(region, -10, 0, 1.4)).toEqual({ x: 10, z: 0 });
  });

  it("with no anchor that fits it takes playerStart (this region has no boss arena)", () => {
    const only = { ...region, spawnAnchors: [{ x: 10, y: 0, z: 0 }] } as unknown as RegionDef;
    expect(bossSpawnAnchorFor(only, -10, 0, GUARDIAN.capsule.radius)).toBeUndefined();
    expect(bossFallbackAnchorFor(only, -10, 0, GUARDIAN.capsule.radius)).toEqual({
      x: OUTER.playerStart.x,
      z: OUTER.playerStart.z,
    });
  });
});

describe("R-12.16 — every region, every boss, every player position", () => {
  it("R-12.16: the chosen point is always an anchor that fits the boss's capsule", () => {
    // The fallback's last step (arena centre, then playerStart) is checked neither for fit nor
    // for the player floor, so shipped content must never reach it.
    const misses: string[] = [];
    const lastStep: string[] = [];
    for (const map of MAP_DEFS) {
      for (const id of map.regionOrder) {
        const region = loadRegion(id)!;
        const b = region.bounds;
        for (const def of BOSS_DEFS) {
          for (let x = b.minX + 5; x < b.maxX; x += 10) {
            for (let z = b.minZ + 5; z < b.maxZ; z += 10) {
              const p = placed(region, def, x, z);
              if (overlapsBossSolid(region, p.x, p.z, def.capsule.radius)) {
                misses.push(`${id} ${def.id} player (${x}, ${z}) -> (${p.x}, ${p.z})`);
              }
              if (!region.spawnAnchors.some((a) => a.x === p.x && a.z === p.z)) {
                lastStep.push(`${id} ${def.id} player (${x}, ${z}) -> (${p.x}, ${p.z})`);
              }
            }
          }
        }
      }
    }
    expect(misses).toEqual([]);
    expect(lastStep).toEqual([]);
  });
});
