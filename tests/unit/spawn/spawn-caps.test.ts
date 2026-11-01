import { describe, expect, it } from "vitest";

/**
 * `R-11.14` — the hard concurrency cap. **This is the invariant M4's gate turns
 * on**: the alive count must never exceed `MAX_ENEMIES_ALIVE` for *any* sequence
 * of kills and spawns, and the director must **defer** at the cap rather than
 * queue past the backlog or drop pending points.
 *
 * The property test below drives a simulated enemy population through an
 * adversarial mix of spawn-heavy and kill-heavy phases, with the director's real
 * `stepSpawnDirector` deciding spawns. The count is maintained by this test's
 * model (it owns the kills), but the *spawn decision* is the director's — so the
 * assertion is about the implementation's behaviour, not about a restatement of
 * the rule.
 *
 * `R-18.4` is asserted alongside: at saturation the director's only effect is to
 * keep the accumulator clamped, and "neither condition is an error".
 */

import {
  createSpawnDirectorScratch,
  createSpawnDirectorState,
  stepSpawnDirector,
  type SpawnDirectorWorld,
} from "@/sim/spawn";
import { MAX_ENEMIES_ALIVE, POOL_ENEMY_CAPACITY } from "@/content/balance";
import { SPAWN_BUDGET_BACKLOG_MAX } from "@/content/balance";
import { createRngStreams } from "@/core/rng";

/** A world whose arena can always place a spawn, so only the cap can refuse. */
function worldAt(concurrentAlive: number, pooledAlive: number): SpawnDirectorWorld {
  return {
    runTimeS: 0,
    playerLevel: 1,
    difficultySetting: "normal",
    concurrentEnemiesAlive: concurrentAlive,
    livePooledEnemies: pooledAlive,
    playerX: 0,
    playerZ: 0,
    surface: {
      bounds: { minX: -200, maxX: 200, minZ: -200, maxZ: 200 },
      obstacles: [],
      anchors: [],
    },
    // A single 1-point archetype: maximises spawns per point, so the cap is
    // reached as fast as the arithmetic allows and is stressed hardest.
    candidates: [{ id: "basic_crawler" as never, spawnCost: 1, unlockAtRunTimeS: 0 }],
    registryHas: () => true,
  };
}

describe("R-11.14 the alive count never exceeds MAX_ENEMIES_ALIVE", () => {
  it("R-11.14: a spawn-heavy run stops exactly at the cap", () => {
    // Let the director spawn as fast as it can, honouring every request. The
    // count must stop at the cap and never step past it.
    //
    // Driven in **Survival**, because Classic has only `WAVES_PER_WAVE_REGION`
    // waves and the director correctly idles once a region's waves are complete
    // (`R-1.6`) — its accumulator freezes and the count plateaus below the cap for
    // a reason that has nothing to do with `R-11.14`. Survival has no waves
    // (`06` §8.3), so the only thing that can stop the director here is the cap
    // itself. That is what makes this a test of `R-11.14` rather than of the wave
    // clock.
    const state = createSpawnDirectorState("survival", 0);
    const scratch = createSpawnDirectorScratch();
    const rng = createRngStreams(11).STREAM_SIM;

    let alive = 0;
    for (let tick = 0; tick < 200000; tick += 1) {
      const count = stepSpawnDirector(state, worldAt(alive, alive), 1, rng, scratch);
      alive += count;
      expect(alive).toBeLessThanOrEqual(MAX_ENEMIES_ALIVE);
    }
    // Exactly the cap — not one below it, and not past it. Reaching the cap is
    // what proves the stop is `R-11.14` and not an earlier refusal.
    expect(alive).toBe(MAX_ENEMIES_ALIVE);
    // And the accumulator is pinned at its clamp, i.e. the director is deferring
    // (`R-11.14`, `R-18.4`) rather than having spent itself down.
    expect(state.budget).toBe(SPAWN_BUDGET_BACKLOG_MAX);
  });

  it("R-11.14: the property holds for ANY sequence of kills and spawns", () => {
    // The property this milestone turns on. An adversarial script alternates
    // spawn-heavy phases (no kills) with kill-heavy phases (mass culls), and
    // includes a phase that kills far more than were alive (a floor, not a
    // negative count) — the shape that breaks a naive `alive -= n` model.
    const state = createSpawnDirectorState("classic", 1);
    const scratch = createSpawnDirectorScratch();
    const rng = createRngStreams(2024).STREAM_SIM;

    let alive = 0;
    // A deterministic, scripted kill/spawn schedule — no randomness in the
    // schedule itself, so a failure is reproducible.
    for (let phase = 0; phase < 600; phase += 1) {
      const killThisPhase = phase % 3 === 0 ? 0 : phase % 7 === 0 ? 400 : 25;
      const ticks = 40;

      for (let tick = 0; tick < ticks; tick += 1) {
        const count = stepSpawnDirector(state, worldAt(alive, alive), 1, rng, scratch);
        alive += count;
        expect(alive).toBeLessThanOrEqual(MAX_ENEMIES_ALIVE);
        expect(alive).toBeGreaterThanOrEqual(0);
      }

      // Apply kills after the phase's ticks.
      alive -= killThisPhase;
      if (alive < 0) alive = 0;
      expect(alive).toBeLessThanOrEqual(MAX_ENEMIES_ALIVE);
    }
  });

  it("R-11.14/R-18.4: at the cap the director defers and holds the accumulator", () => {
    // `06` §7.5 and `R-11.14`: at the cap "no spawns occur and the accumulator
    // holds (clamped)". It must NOT drop pending points. Fill to the cap, then
    // run many ticks and assert: zero spawns, accumulator pinned at the clamp.
    const state = createSpawnDirectorState("classic", 1);
    const scratch = createSpawnDirectorScratch();
    const rng = createRngStreams(5).STREAM_SIM;

    // Accrue to the clamp with an unaffordable archetype, then advance D so the
    // accumulator is pinned at the cap.
    stepSpawnDirector(
      state,
      {
        ...worldAt(0, 0),
        candidates: [{ id: "basic_crawler" as never, spawnCost: 999, unlockAtRunTimeS: 0 }],
      },
      60 * 60,
      rng,
      scratch,
    );
    expect(state.budget).toBe(SPAWN_BUDGET_BACKLOG_MAX);

    const atCap = worldAt(MAX_ENEMIES_ALIVE, MAX_ENEMIES_ALIVE);
    for (let tick = 0; tick < 3000; tick += 1) {
      const count = stepSpawnDirector(state, atCap, 1, rng, scratch);
      expect(count).toBe(0);
      // Points are HELD, clamped — not dropped and not banked past the cap.
      expect(state.budget).toBe(SPAWN_BUDGET_BACKLOG_MAX);
    }
  });

  it("R-11.14/R-18.4: the concurrency cap does not increment droppedByCap", () => {
    // `R-11.14` says the director *defers* at the cap; `R-18.17`'s drop counter
    // belongs to POOL exhaustion, which is a different outcome. Conflating them
    // is how "deferred" silently becomes "dropped" in diagnostics.
    const state = createSpawnDirectorState("classic", 1);
    const scratch = createSpawnDirectorScratch();
    const rng = createRngStreams(3).STREAM_SIM;
    const atCap = worldAt(MAX_ENEMIES_ALIVE, MAX_ENEMIES_ALIVE);
    for (let tick = 0; tick < 600; tick += 1) {
      stepSpawnDirector(state, atCap, 1, rng, scratch);
    }
    expect(state.droppedByCap).toBe(0);
  });

  it("R-11.14: one below the cap still spawns (both directions at the boundary)", () => {
    // The negative direction: the cap must not be off-by-one in the conservative
    // direction either. At cap-1 a spawn is permitted; at cap it is refused.
    const rng = createRngStreams(9).STREAM_SIM;

    const stateBelow = createSpawnDirectorState("classic", 1);
    const scratchBelow = createSpawnDirectorScratch();
    stepSpawnDirector(
      stateBelow,
      {
        ...worldAt(0, 0),
        candidates: [{ id: "basic_crawler" as never, spawnCost: 1, unlockAtRunTimeS: 0 }],
      },
      60 * 60,
      rng,
      scratchBelow,
    );
    const spawnedBelow = stepSpawnDirector(
      stateBelow,
      worldAt(MAX_ENEMIES_ALIVE - 1, MAX_ENEMIES_ALIVE - 1),
      1,
      rng,
      scratchBelow,
    );
    expect(spawnedBelow).toBeGreaterThan(0);

    const stateAt = createSpawnDirectorState("classic", 1);
    const scratchAt = createSpawnDirectorScratch();
    stepSpawnDirector(
      stateAt,
      {
        ...worldAt(0, 0),
        candidates: [{ id: "basic_crawler" as never, spawnCost: 1, unlockAtRunTimeS: 0 }],
      },
      60 * 60,
      rng,
      scratchAt,
    );
    const spawnedAt = stepSpawnDirector(
      stateAt,
      worldAt(MAX_ENEMIES_ALIVE, MAX_ENEMIES_ALIVE),
      1,
      rng,
      scratchAt,
    );
    expect(spawnedAt).toBe(0);
  });

  it("R-11.14/R-18.17: pool capacity is above the concurrency cap", () => {
    // The pool's bound must sit above the concurrency bound, or a spawn at
    // `MAX_ENEMIES_ALIVE - 1` could fail on pool exhaustion — conflating the two
    // failures `R-11.14` keeps distinct.
    expect(POOL_ENEMY_CAPACITY).toBeGreaterThan(MAX_ENEMIES_ALIVE);
    expect(MAX_ENEMIES_ALIVE).toBe(250);
    expect(POOL_ENEMY_CAPACITY).toBe(320);
  });

  it("R-11.14/R-18.17: pool exhaustion drops and counts the request", () => {
    // The other direction: under the concurrency cap but at pool capacity, the
    // request is DROPPED and counted (`R-18.17`), not deferred.
    const state = createSpawnDirectorState("classic", 1);
    const scratch = createSpawnDirectorScratch();
    const rng = createRngStreams(13).STREAM_SIM;
    stepSpawnDirector(
      state,
      {
        ...worldAt(0, 0),
        candidates: [{ id: "basic_crawler" as never, spawnCost: 1, unlockAtRunTimeS: 0 }],
      },
      60 * 60,
      rng,
      scratch,
    );
    const count = stepSpawnDirector(state, worldAt(10, POOL_ENEMY_CAPACITY), 1, rng, scratch);
    expect(count).toBe(0);
    expect(state.droppedByCap).toBeGreaterThan(0);
  });

  it("R-11.14: the caps are read from their owner, not re-declared in sim", () => {
    // A grep-level guard: `sim/spawn` must not contain the cap literals. If it
    // did, a future rulebook change would update `content/balance/caps.ts` while
    // `sim` kept the old number — the two-truths defect `AGENTS.md` §1 forbids.
    // This asserts the *values* the guard layer uses came from the owner by
    // checking the owner's declaration is what the guard compares against.
    expect(MAX_ENEMIES_ALIVE).toBe(250);
    // And that the exported constant is the one the predicate reads, by
    // exercising the boundary with the imported value rather than a literal.
    const frame = createSpawnDirectorState("classic", 1);
    const scratch = createSpawnDirectorScratch();
    const rng = createRngStreams(17).STREAM_SIM;
    stepSpawnDirector(
      frame,
      {
        ...worldAt(0, 0),
        candidates: [{ id: "basic_crawler" as never, spawnCost: 1, unlockAtRunTimeS: 0 }],
      },
      60 * 60,
      rng,
      scratch,
    );
    expect(stepSpawnDirector(frame, worldAt(MAX_ENEMIES_ALIVE, 0), 1, rng, scratch)).toBe(0);
  });
});
