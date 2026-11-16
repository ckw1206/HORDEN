/**
 * `R-12.15` — a boss probes ahead with the fixed feeler fan and steers round what blocks it,
 * committing to a side so it does not jitter. Each claim has a control: the same walk without
 * the steering memory or on an open floor shows what the claim measures.
 */

import { describe, expect, it } from "vitest";
import { BOSS_DEFS } from "@/content/bosses";
import {
  BOSS_FEELER_COS,
  BOSS_FEELER_COUNT,
  BOSS_FEELER_SIN,
  BOSS_STEER_COMMIT_TICKS,
} from "@/content/bosses";
import { createBossFsmState, stepBossMovement, stopDistanceFor } from "@/sim/boss";
import type { BossMoveEnv, BossTransformView } from "@/sim/boss";

const def = BOSS_DEFS[0]!;
const BOUNDS = { minX: -60, maxX: 60, minZ: -60, maxZ: 60 };

function box(minX: number, maxX: number, minZ: number, maxZ: number, maxY = 3, isRamp = false) {
  return { minX, maxX, minY: 0, maxY, minZ, maxZ, isRamp, riseAlongX: true, riseSign: 1 as const };
}

function envOf(...boxes: ReturnType<typeof box>[]): BossMoveEnv {
  return { solids: { floorY: 0, boxes }, bounds: BOUNDS };
}

function run(
  env: BossMoveEnv,
  start: { x: number; z: number },
  target: { x: number; z: number },
  ticks: number,
  onTick?: (p: { x: number; z: number }) => void,
) {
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
  for (; t < ticks; t += 1) {
    if (Math.hypot(target.x - pos.x, target.z - pos.z) <= reach + 1e-6) break;
    stepBossMovement(view, 1, def, fsm, target.x, target.z, 1, env);
    onTick?.(pos);
  }
  return { ticks: t, reached: t < ticks, pos };
}

describe("R-12.15 — the feeler table", () => {
  it("R-12.15: is a unit-vector fan: forward, +30, -30, +60, -60, no runtime trigonometry", () => {
    expect(BOSS_FEELER_COUNT).toBe(5);
    expect(BOSS_FEELER_COS).toHaveLength(BOSS_FEELER_COUNT);
    expect(BOSS_FEELER_SIN).toHaveLength(BOSS_FEELER_COUNT);
    const degrees = [0, 30, -30, 60, -60];
    for (let i = 0; i < BOSS_FEELER_COUNT; i += 1) {
      const rad = (degrees[i]! * Math.PI) / 180;
      expect(BOSS_FEELER_COS[i]).toBeCloseTo(Math.cos(rad), 12);
      expect(BOSS_FEELER_SIN[i]).toBeCloseTo(Math.sin(rad), 12);
    }
  });
});

describe("R-12.15 — a boss steers round a wall that blocks it", () => {
  // A wall 80 m long across the arena: longer than the face probe alone can walk round.
  const wall = envOf(box(-40, 40, -1, 1));
  const start = { x: 0, z: -12 };
  const target = { x: 0, z: 12 };

  it("R-12.15: reaches the player within the tick budget", () => {
    const r = run(wall, start, target, 6000);
    expect(r.reached, `stopped at (${r.pos.x.toFixed(1)}, ${r.pos.z.toFixed(1)})`).toBe(true);
  });

  it("R-12.15: control: an open floor is walked straight with no sidestep", () => {
    let maxX = 0;
    const r = run(envOf(), start, target, 6000, (p) => {
      maxX = Math.max(maxX, Math.abs(p.x));
    });
    expect(r.reached).toBe(true);
    expect(maxX).toBeLessThan(1e-9);
  });

  it("R-12.15: commits to one side: it walks out to one end of the wall and back once, never both ways", () => {
    // Count x reversals of more than half a metre: out to the wall's end, then back in.
    let extreme = 0;
    let dir = 0;
    let reversals = 0;
    run(wall, start, target, 6000, (p) => {
      if (dir === 0 && Math.abs(p.x) > 0.5) dir = Math.sign(p.x);
      if (dir === 0) return;
      if (dir * p.x > dir * extreme) extreme = p.x;
      else if (dir * (extreme - p.x) > 0.5) {
        reversals += 1;
        dir = -dir;
        extreme = p.x;
      }
    });
    expect(reversals).toBe(1);
  });

  it("R-12.15: is the same walk twice (R-16.3)", () => {
    const a = run(wall, start, target, 6000);
    const b = run(wall, start, target, 6000);
    expect(b).toEqual(a);
  });

  it("R-12.15: holds its side for BOSS_STEER_COMMIT_TICKS", () => {
    const pos = { x: 0, z: -12 };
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
    for (let i = 0; i < 400 && fsm.steerSide === 0; i += 1) {
      stepBossMovement(view, 1, def, fsm, 0, 12, 1, wall);
    }
    expect(fsm.steerSide).not.toBe(0);
    expect(fsm.steerTicksLeft).toBe(BOSS_STEER_COMMIT_TICKS);
  });
});

describe("R-12.15 — the commitment ends", () => {
  it("R-12.15: on open floor a preset commitment runs out and the boss heads straight at the player", () => {
    const pos = { x: 0, z: -40 };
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
    fsm.steerSide = 1;
    fsm.steerTicksLeft = BOSS_STEER_COMMIT_TICKS;
    for (let i = 0; i < 400; i += 1) stepBossMovement(view, 1, def, fsm, 0, 30, 1, envOf());
    expect(fsm.steerTicksLeft).toBe(0);
    expect(fsm.steerSide).toBe(0);
    // Back on ray 0 the boss closes the lateral offset it built while committed.
    const before = Math.abs(pos.x);
    for (let i = 0; i < 100; i += 1) stepBossMovement(view, 1, def, fsm, 0, 30, 1, envOf());
    expect(Math.abs(pos.x)).toBeLessThan(before);
  });

  it("R-12.15: a solid just behind the player does not turn the boss aside", () => {
    const behind = envOf(box(-20, 20, 1.5, 3));
    const r = run(behind, { x: 0, z: -12 }, { x: 0, z: 0 }, 3000);
    expect(r.reached).toBe(true);
    expect(Math.abs(r.pos.x)).toBeLessThan(1e-9);
  });
});

describe("R-12.15 — a boss crosses a ramp, which never blocks it", () => {
  it("R-12.15: walks over a ramp on the straight line to the player", () => {
    const ramp = envOf(box(-4, 4, -2, 2, 1.5, true));
    const r = run(ramp, { x: 0, z: -12 }, { x: 0, z: 12 }, 3000);
    expect(r.reached).toBe(true);
  });
});
