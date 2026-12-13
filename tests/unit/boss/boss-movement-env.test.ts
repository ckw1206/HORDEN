/**
 * `R-12.14` (5) / `R-2.4` / `R-2.9` — a walking boss is swept against the region's obstacles and
 * clamped to the arena by its capsule radius, so it slides along what blocks it and still
 * reaches a player standing in a corner or behind a platform face.
 *
 * Each claim has a control that varies the thing it protects: with no arena the same walk goes
 * through the platform (so the obstacle checks can fail), and a player cannot be reached by a
 * boss that is held off by a sealed obstacle ring (so "reached" is not trivially true).
 */

import { describe, expect, it } from "vitest";
import { BOSS_DEFS, type BossDef } from "@/content/bosses";
import { requireRegion } from "@/content/maps/verdant_wilds";
import { PLAYER_CAPSULE_RADIUS_M } from "@/content/player";
import { BOSS_NAV_CLEARANCE_M, FlowField } from "@/sim/ai/flow-field";
import { createBossFsmState, stepBossMovement, stopDistanceFor } from "@/sim/boss";
import type { BossMoveEnv, BossTransformView } from "@/sim/boss";
import { solidsFor } from "@/sim/player";

const DEEP = requireRegion("region_verdant_deep" as never);
const SANCTUM = requireRegion("region_rootheart_sanctum" as never);

/** The sim's flow field toward `target`, as the enemy AI system leaves it each tick (D-668). */
function flowFor(
  env: BossMoveEnv | undefined,
  target: { x: number; z: number },
): FlowField | undefined {
  if (env === undefined) return undefined;
  const flow = new FlowField(BOSS_NAV_CLEARANCE_M);
  flow.refresh(env.solids, env.bounds, 0, target.x, target.z);
  return flow;
}

function envOf(region: typeof DEEP): BossMoveEnv {
  return { solids: solidsFor(region), bounds: region.bounds };
}

interface Walker {
  readonly pos: { x: number; z: number };
  readonly view: BossTransformView;
}

function walker(x: number, z: number): Walker {
  const pos = { x, z };
  return {
    pos,
    view: {
      xzOf: (_i, out) => {
        out.x = pos.x;
        out.z = pos.z;
        return true;
      },
      moveTo: (_i, nx, nz) => {
        pos.x = nx;
        pos.z = nz;
      },
      setFacing: () => {},
    },
  };
}

function walk(
  def: BossDef,
  start: { x: number; z: number },
  target: { x: number; z: number },
  env: BossMoveEnv | undefined,
  ticks: number,
  onTick?: (pos: { x: number; z: number }) => void,
): { x: number; z: number; distance: number; ticksUsed: number } {
  const w = walker(start.x, start.z);
  const fsm = createBossFsmState(def, 1000);
  fsm.state = "ACTIVE";
  const reach = stopDistanceFor(def, 1);
  let used = 0;
  for (; used < ticks; used += 1) {
    const dist = Math.hypot(target.x - w.pos.x, target.z - w.pos.z);
    if (dist <= reach + 1e-6) break;
    stepBossMovement(w.view, 1, def, fsm, target.x, target.z, 1, env, flowFor(env, target));
    onTick?.(w.pos);
  }
  return {
    x: w.pos.x,
    z: w.pos.z,
    distance: Math.hypot(target.x - w.pos.x, target.z - w.pos.z),
    ticksUsed: used,
  };
}

/** Whether a capsule of `radius` at `(x, z)` overlaps any blocking solid by more than `skin`. */
function intrudes(env: BossMoveEnv, x: number, z: number, radius: number, skin: number): boolean {
  for (const box of env.solids.boxes) {
    if (box.isRamp || box.maxY <= 0.5) continue;
    if (
      x > box.minX - radius + skin &&
      x < box.maxX + radius - skin &&
      z > box.minZ - radius + skin &&
      z < box.maxZ + radius - skin
    ) {
      return true;
    }
  }
  return false;
}

describe("R-12.14 — a boss reaches a player standing in a corner", () => {
  for (const def of BOSS_DEFS) {
    for (const [name, region] of [
      ["region 2", DEEP],
      ["region 3", SANCTUM],
    ] as const) {
      const env = envOf(region);
      const r = PLAYER_CAPSULE_RADIUS_M;
      const b = region.bounds;
      const corners = [
        { x: b.maxX - r, z: b.maxZ - r },
        { x: b.minX + r, z: b.maxZ - r },
        { x: b.maxX - r, z: b.minZ + r },
        { x: b.minX + r, z: b.minZ + r },
      ];
      it(`${def.id} walks to a player in each ${name} corner and stays inside the arena`, () => {
        for (const corner of corners) {
          // Start from the opposite side of the arena, on the player's anchor row.
          const start = { x: -corner.x * 0.4, z: -corner.z * 0.4 };
          const end = walk(def, start, corner, env, 6000, (p) => {
            expect(p.x).toBeGreaterThanOrEqual(b.minX + def.capsule.radius - 1e-9);
            expect(p.x).toBeLessThanOrEqual(b.maxX - def.capsule.radius + 1e-9);
            expect(p.z).toBeGreaterThanOrEqual(b.minZ + def.capsule.radius - 1e-9);
            expect(p.z).toBeLessThanOrEqual(b.maxZ - def.capsule.radius + 1e-9);
          });
          expect(
            end.distance,
            `${def.id} stuck at (${end.x.toFixed(2)}, ${end.z.toFixed(2)}) for the corner (${corner.x}, ${corner.z})`,
          ).toBeLessThanOrEqual(stopDistanceFor(def, 1) + 1e-6);
        }
      });
    }
  }

  it("the boss really walks: a corner is far from the start (control)", () => {
    const def = BOSS_DEFS[0]!;
    const b = DEEP.bounds;
    const corner = { x: b.maxX - PLAYER_CAPSULE_RADIUS_M, z: b.maxZ - PLAYER_CAPSULE_RADIUS_M };
    const end = walk(def, { x: 0, z: 0 }, corner, envOf(DEEP), 6000);
    expect(end.ticksUsed).toBeGreaterThan(500);
  });
});

describe("R-12.14 — a boss slides round a platform face", () => {
  const env = envOf(DEEP);
  const def = BOSS_DEFS[0]!;
  const radius = def.capsule.radius;
  // Region 2's north platform spans x -11..11, z 43..57. The boss starts hard against its
  // east face; the player stands at the face's foot, on the far side, in the lee of the platform.
  const start = { x: 12.6, z: 42.6 };
  const target = { x: 4.4, z: 42.6 };

  it("R-12.14: reaches the player, never overlapping a solid, round the face", () => {
    let intruded = false;
    const end = walk(def, start, target, env, 3000, (p) => {
      if (intrudes(env, p.x, p.z, radius, 1e-6)) intruded = true;
    });
    expect(intruded, "the boss overlapped an obstacle").toBe(false);
    expect(end.distance).toBeLessThanOrEqual(stopDistanceFor(def, 1) + 1e-6);
    expect(end.ticksUsed).toBeLessThan(3000);
  });

  it("with no arena the same walk goes through the platform (control)", () => {
    let intruded = false;
    walk(def, start, target, undefined, 3000, (p) => {
      if (intrudes(env, p.x, p.z, radius, 1e-6)) intruded = true;
    });
    expect(intruded).toBe(true);
  });

  it("is the same walk twice (R-16.3)", () => {
    const a = walk(def, start, target, env, 3000);
    const b = walk(def, start, target, env, 3000);
    expect(b).toEqual(a);
  });
});

describe("R-12.14 — a boss does not tunnel through a thin obstacle", () => {
  it("holds at the face of a sealed box it cannot get round, instead of crossing it", () => {
    // A synthetic arena: a wall across the whole width, so no route exists.
    const wall = {
      minX: -50,
      maxX: 50,
      minY: 0,
      maxY: 3,
      minZ: -1,
      maxZ: 1,
      isRamp: false,
      riseAlongX: true,
      riseSign: 1 as const,
    };
    const env: BossMoveEnv = {
      solids: { floorY: 0, boxes: [wall] },
      bounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 },
    };
    const def = BOSS_DEFS[0]!;
    let crossed = false;
    const end = walk(def, { x: 0, z: -20 }, { x: 0, z: 20 }, env, 4000, (p) => {
      if (p.z > -1) crossed = true;
    });
    expect(crossed, "the boss crossed the wall").toBe(false);
    expect(end.distance, "no route exists, so the player is not reached").toBeGreaterThan(
      stopDistanceFor(def, 1),
    );
  });
});
