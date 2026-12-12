/**
 * `AGENTS.md` §4 hot-path allocation control for the engine mover (`DECISIONS.md` D-529).
 *
 * The instrument is V8's `total_allocated_bytes`: the monotonic count of heap bytes allocated, read
 * around the calls under test, so a collection between reads cannot hide an allocation.
 *
 * Three claims:
 *  1. The open-ground path (a step no solid is near) allocates nothing: the broad phase answers
 *     with arithmetic over preallocated arrays. The ceiling is a few bytes per call, the same as a
 *     bare loop writing two doubles into an object (measured at the same time as the control).
 *  2. A step that reaches the engine allocates what the engine's JS binding allocates for its
 *     vector, shape and result wrappers. Measured on the stress region: about 1.2 KB for a slide near
 *     a rock, 5.7 KB for a push-out, 1.9 KB for a feeler cast. The ceilings below are those
 *     measurements rounded up by about a third.
 *  3. Over 300 ticks of the `13` §10 stress scene the engine mover's whole cost stays inside the
 *     stock tick's own allocation noise: stock allocates 0.75 to 0.96 MB per tick across repeats
 *     (the simulation's own allocation, a 25% spread run to run), and the engine run is held to
 *     stock plus the bytes of the engine calls it made, at the per-call ceilings.
 */

import { getHeapStatistics } from "node:v8";
import { describe, expect, it } from "vitest";
import { minAllocatedBytesPerCall } from "../unit/render/alloc-guard";
import { requireRegion } from "@/content/maps";
import { enemyMoveBackend, setEnemyMoveBackend, solidsFor } from "@/sim/world";
import {
  EngineEnemyMoveBackend,
  SEES_BOSS,
  SEES_ENEMY,
  SEES_PLAYER,
  StaticWorld,
} from "@/sim/physics";
import {
  STRESS_LOAD_ON,
  buildStressScene,
  driveLoad,
  loadStressTape,
  settleLevelUp,
  stepSimOnly,
  stepStress,
} from "../fixtures/replays/stress.scene";

/** `total_allocated_bytes` is in Node's `v8.getHeapStatistics()` but not in its type declarations. */
const allocated = (): number =>
  (getHeapStatistics() as unknown as { total_allocated_bytes: number }).total_allocated_bytes;

/**
 * Bytes allocated per call of `fn`: the least over timed batches, run until the least stops
 * improving (`minAllocatedBytesPerCall`), so a batch the optimiser spent compiling or
 * deoptimising, or a runner that compiles late, cannot fail a path that does not allocate in
 * steady state.
 */
const bytesPerCall = (fn: () => void, calls: number): number => minAllocatedBytesPerCall(fn, calls);

/**
 * The least of up to `MEASURE_ROUNDS` fresh measurements, stopping once one is under `ceiling`. A
 * measurement that ends before the optimiser settles on a path's code can still carry a boxed
 * double per call (16.02 against the 16 B ceiling on a loaded arm64 runner), and the next one
 * reuses the compiled code. A path that allocates in every call measures at or over its bytes in
 * every round (a planted heap number measures 16.0 each time), so it still fails.
 */
const MEASURE_ROUNDS = 3;
const leastUnder = (measure: () => number, ceiling: number): number => {
  let least = Number.POSITIVE_INFINITY;
  for (let round = 0; round < MEASURE_ROUNDS && !(least < ceiling); round += 1) {
    least = Math.min(least, measure());
  }
  return least;
};

/** Ceilings, bytes per call: the binding's wrapper allocation, measured and rounded up. */
const OPEN_CEILING = 16;
const NEAR_SLIDE_CEILING = 1600;
const PLAYER_STEP_CEILING = 1100;
const OWN_STEP_CEILING = 16;
const PUSH_OUT_CEILING = 8000;
const FEELER_CEILING = 2500;

describe("engine mover hot path (AGENTS §4, D-529)", () => {
  const region = requireRegion("region_verdant_outer" as Parameters<typeof requireRegion>[0]);
  const solids = solidsFor(region);
  const b = region.bounds;
  const rock = solids.boxes.find((bx, i) => i >= region.elevation.length && bx.maxY > 1)!;
  const zc = (rock.minZ + rock.maxZ) / 2;
  const out = { x: 0, z: 0 };
  const world = new StaticWorld(solids, b, region.elevation.length);

  it("the open-ground path allocates nothing, against a bare-loop control", () => {
    // The arguments are computed once: a double computed at the call site is a new heap number
    // per call while the code is still in the mid tier (the caller's allocation, not the path's).
    const fromX = b.minX + 1;
    const fromZ = b.minZ + 1;
    const toX = b.minX + 1.1;
    const toZ = b.minZ + 1.1;
    const open = leastUnder(
      () =>
        bytesPerCall(
          () => world.slide(b, SEES_ENEMY, fromX, fromZ, toX, toZ, 0.4, 1.2, out),
          100_000,
        ),
      OPEN_CEILING,
    );
    let i = 0;
    const control = bytesPerCall(() => {
      i += 1;
      out.x = i * 0.5;
      out.z = i * 0.25;
    }, 100_000);
    expect(open).toBeLessThan(OPEN_CEILING);
    expect(open - control, "no more than the control loop's own writes").toBeLessThan(OPEN_CEILING);
    expect(world.engineSlides, "the open path never reached the engine").toBe(0);
  });

  it("a player axis step asks the engine's broad phase and stays under its measured ceiling (D-550)", () => {
    const step = (fromX: number, dx: number, feet: number): number =>
      bytesPerCall(
        () => world.slidePlayerAxis(SEES_PLAYER, fromX, feet, zc, dx, 0, 0.4, 1.8, out),
        20_000,
      );
    const into = step(rock.minX - 0.6, 0.2, 0);
    const over = step(rock.minX - 0.6, 0.2, rock.maxY);
    const open = step(b.minX + 1, 0.1, 0);
    // Measured: 794 B into the rock, 795 B over its top, 499 B in open ground (the binding's vector
    // wrappers for the query's two arguments and callback); the enemy slide near a rock is about 1.2 KB.
    expect(into, "a step into the rock").toBeLessThan(PLAYER_STEP_CEILING);
    expect(over, "a step over its top").toBeLessThan(PLAYER_STEP_CEILING);
    expect(open, "a step in open ground").toBeLessThan(PLAYER_STEP_CEILING);
    expect(into, "the query allocates, so the instrument sees the call").toBeGreaterThan(
      OPEN_CEILING,
    );
    expect(world.engineSlides, "the player never reaches the character controller").toBe(0);
  });

  it("our share of a player axis step, with the engine's query stubbed to a no-op, allocates at most 16 B", () => {
    const own = new StaticWorld(solids, b, region.elevation.length);
    const engine = (own as unknown as { world: { collidersWithAabbIntersectingAabb: unknown } })
      .world;
    let calls = 0;
    engine.collidersWithAabbIntersectingAabb = (): void => {
      calls += 1;
    };
    // The arguments are computed once: a double computed at the call site and passed to a function
    // too big to inline is a new heap number (16 B), the caller's allocation and not the step's.
    const fromX = rock.minX - 0.6;
    const bytes = leastUnder(
      () =>
        bytesPerCall(
          () => own.slidePlayerAxis(SEES_PLAYER, fromX, 0, zc, 0.2, 0, 0.4, 1.8, out),
          100_000,
        ),
      OWN_STEP_CEILING,
    );
    const zAxis = leastUnder(
      () =>
        bytesPerCall(
          () => own.slidePlayerAxis(SEES_PLAYER, fromX, 0, zc, 0, 0.17, 0.4, 1.8, out),
          100_000,
        ),
      OWN_STEP_CEILING,
    );
    expect(calls, "the stub stood in for the engine's query").toBeGreaterThan(100_000);
    expect(bytes, "x axis").toBeLessThan(OWN_STEP_CEILING);
    expect(zAxis, "z axis").toBeLessThan(OWN_STEP_CEILING);
  });

  it("an engine slide, a push-out and a feeler cast stay under their measured ceilings", () => {
    const near = bytesPerCall(
      () => world.slide(b, SEES_ENEMY, rock.minX - 0.6, zc, rock.minX - 0.5, zc, 0.4, 1.2, out),
      20_000,
    );
    const inside = bytesPerCall(
      () => world.slide(b, SEES_ENEMY, rock.minX + 0.5, zc, rock.minX + 0.6, zc, 0.4, 1.2, out),
      20_000,
    );
    const feeler = bytesPerCall(
      () => world.castCapsuleBlocked(SEES_BOSS, rock.minX - 3, zc, 6, 0, 1.0, 3, 0.999),
      20_000,
    );
    expect(near).toBeLessThan(NEAR_SLIDE_CEILING);
    expect(inside).toBeLessThan(PUSH_OUT_CEILING);
    expect(feeler).toBeLessThan(FEELER_CEILING);
    // the control: an engine call does allocate, so the instrument can see the difference
    expect(near).toBeGreaterThan(OPEN_CEILING);
  });

  it("300 stress ticks: the engine run stays within stock plus its own engine calls", () => {
    const installed = enemyMoveBackend();
    const run = (engine: boolean): { perTick: number; engineCalls: number } => {
      const backend = new EngineEnemyMoveBackend();
      setEnemyMoveBackend(engine ? backend : null);
      const { tape } = loadStressTape();
      const scene = buildStressScene(STRESS_LOAD_ON);
      for (let i = 0; i < 600; i += 1) stepStress(scene, tape);
      let bytes = 0;
      for (let i = 0; i < 300; i += 1) {
        driveLoad(scene);
        const before = allocated();
        stepSimOnly(scene, tape);
        bytes += allocated() - before;
        settleLevelUp(scene);
      }
      const w = backend.worldFor(region, b);
      return { perTick: bytes / 300, engineCalls: engine ? w.engineSlides : 0 };
    };
    try {
      const stock = [run(false), run(false), run(false)]
        .map((r) => r.perTick)
        .sort((x, y) => x - y);
      const engine = [run(true), run(true), run(true)];
      const engineBytes = engine.map((r) => r.perTick).sort((x, y) => x - y);
      const calls = Math.max(...engine.map((r) => r.engineCalls));
      // The stock minimum is the quietest tick stream; the engine run may exceed it by the
      // stock's own run-to-run spread plus the engine calls at their push-out ceiling.
      const spread = stock[2]! - stock[0]!;
      const budget = stock[0]! + spread + (calls / 900) * PUSH_OUT_CEILING;
      expect(engineBytes[0], `engine ${engineBytes[0]} B/tick, budget ${budget}`).toBeLessThan(
        budget,
      );
      expect(calls, "the stress run did reach the engine (the control is live)").toBeGreaterThan(0);
    } finally {
      setEnemyMoveBackend(installed);
    }
  }, 600_000);
});
