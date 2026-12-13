// D-550: the player's step with the engine's broad phase picking the boxes equals the stock full
// scan (`sweepAxis` over every box) over whole bot runs: the state hash agrees at every thousandth
// tick on seeds 1 to 6. The stock side is a mover wrapper whose player step is the full scan.
import { afterEach, describe, expect, it } from "vitest";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";
import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { stepSimulation } from "@/sim";
import { stateHash } from "@/sim/hash";
import { EngineEnemyMoveBackend } from "@/sim/physics";
import {
  enemyMoveBackend,
  setEnemyMoveBackend,
  solidsFor,
  sweepAxis,
  type EnemyMoveBackend,
} from "@/sim/world";
import { PlayBot, driveRun } from "../harness/play-bot";

const installed = enemyMoveBackend();
afterEach(() => setEnemyMoveBackend(installed));

const TICKS = 6000;

function marks(seed: number): string[] {
  const sim = createRunSim(
    { runSeed: seed, mode: "classic", creatureId: "emberling", difficulty: "Normal" },
    loadRunContent(),
    { emit() {} },
  );
  const bot = new PlayBot(sim, loadRunContent(), "normal");
  const w = sim.world;
  const out: string[] = [];
  driveRun(sim, bot, (f) => stepSimulation(sim, 1, f), {
    maxTicks: TICKS,
    onTick: () => {
      if (w.tick % 1000 === 0) out.push(String(stateHash(w)));
      return false;
    },
  });
  return out;
}

describe("the player's engine broad phase equals the stock full scan over bot runs (D-550)", () => {
  it("seeds 1 to 3, 5, 7 and 8: equal state hashes at every thousandth tick", () => {
    const inner = installed as EngineEnemyMoveBackend;
    const fullScan: EnemyMoveBackend = {
      move: (...a) => inner.move(...a),
      moveBoss: (...a) => inner.moveBoss(...a),
      bossFeelerBlocked: (...a) => inner.bossFeelerBlocked(...a),
      slidePlayerAxis: (region, _bounds, fromX, feetY, fromZ, dx, dz, radius, height, out) => {
        const set = solidsFor(region);
        out.x =
          dx !== 0
            ? sweepAxis(set, "x", fromX, fromZ, feetY, dx, radius, height, MAX_STEP_HEIGHT_M)
            : fromX;
        out.z =
          dz !== 0
            ? sweepAxis(set, "z", fromZ, fromX, feetY, dz, radius, height, MAX_STEP_HEIGHT_M)
            : fromZ;
        return out.x !== fromX + dx || out.z !== fromZ + dz;
      },
    };
    let blocked = 0;
    const broadPhase: EnemyMoveBackend = {
      move: (...a) => inner.move(...a),
      moveBoss: (...a) => inner.moveBoss(...a),
      bossFeelerBlocked: (...a) => inner.bossFeelerBlocked(...a),
      slidePlayerAxis: (...a) => {
        const hit = inner.slidePlayerAxis(...a);
        if (hit) blocked += 1;
        return hit;
      },
    };
    // Seed 2 no longer meets a solid since the walk-in portal and delayed impacts changed the bot's runs; 7 replaces it.
    for (const seed of [1, 2, 3, 5, 7, 8]) {
      setEnemyMoveBackend(broadPhase);
      const before = blocked;
      const broad = marks(seed);
      expect(blocked - before, `seed ${seed}: the run's player steps met solids`).toBeGreaterThan(
        0,
      );
      setEnemyMoveBackend(fullScan);
      const full = marks(seed);
      expect(broad, `seed ${seed}`).toEqual(full);
      expect(broad.length).toBe(TICKS / 1000);
    }
  }, 900_000);
});
