/**
 * `spawn-cap-reachable` — `R-11.14`'s concurrency guard **exercised end-to-end**
 * on the live path.
 *
 * **Why this file exists.** `SpawnGuard.AtConcurrencyCap` must be
 * able to fire from `stepSimulation`: deferral logic that is unit-proven in
 * isolation but fed constant guard inputs would be **unreachable in production**.
 * The counter must be maintained below order 300 **and** the guard *shown
 * exercised*.
 * The drain (`BossStartSystem@250`) supplies a real population; this file shows
 * the guard acting on it, in both directions.
 *
 * **Why each half discriminates its two hypotheses.**
 *
 * - **AT the cap (`alive == MAX_ENEMIES_ALIVE`)**: the director must produce
 *   **zero** requests and hold its accumulator. Under "guard absent / forced open"
 *   it keeps spending and produces ≥1 request. Expected values 0 vs ≥1 — different,
 *   so the result is evidence.
 * - **BELOW the cap (`alive == MAX_ENEMIES_ALIVE - 1`)**: the director must
 *   produce **at least one** request. This is the direction `AGENTS.md` §6 warns
 *   about: a one-directional "refuses at the cap" test cannot detect a guard that
 *   **rejects legal input** — stuck permanently closed. That hypothesis predicts 0;
 *   the correct implementation predicts ≥1. Again different.
 *
 * Both halves drive the **same** director call on the **same** world shape and
 * differ only in the injected count, so the control variable is exactly the one
 * the claim is about (`AGENTS.md` §6: verify the control actually varies).
 */

import { LIVE_TUNING } from "@/content/tuning";
import { describe, expect, it } from "vitest";
import { createRngStreams } from "@/core/rng";
import type { InputFrame } from "@/core/input";
import { MAX_ENEMIES_ALIVE, SPAWN_BUDGET_BACKLOG_MAX } from "@/content/balance";
import {
  createSpawnDirectorScratch,
  createSpawnDirectorState,
  enemiesAlive,
  stepSpawnDirector,
  type SpawnDirectorWorld,
} from "@/sim/spawn";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";
import { setInvulnerable } from "@/sim/combat";
import { healthStoreFor } from "@/sim/systems/health-system";
import { playerHandleOf } from "@/sim/player";

/**
 * The `R-11.16` candidate list, in ascending id order (`R-16.4`). Two 1-point
 * archetypes, unlocked at run time 0, so a funded tick can always afford at least
 * one — which is what makes "0 requests" attributable to the guard rather than to
 * an empty or unaffordable candidate set.
 */
const CANDIDATES = [
  { id: "basic_crawler", spawnCost: 1, unlockAtRunTimeS: 0 },
  { id: "fast_skitter", spawnCost: 1, unlockAtRunTimeS: 0 },
] as unknown as SpawnDirectorWorld["candidates"];

/** A director world with a chosen live population and a funded tick. */
function worldAt(aliveEnemies: number): SpawnDirectorWorld {
  return {
    runTimeS: 30,
    playerLevel: 1,
    difficultySetting: "normal",
    concurrentEnemiesAlive: aliveEnemies,
    // The pool is held at the population, as `livePooledEnemies` does on the
    // production path, so the **concurrency** guard is the one under test rather
    // than the pool guard firing first.
    livePooledEnemies: aliveEnemies,
    playerX: 0,
    playerZ: 0,
    surface: {
      bounds: { minX: -70, maxX: 70, minZ: -70, maxZ: 70 },
      obstacles: [],
      anchors: [],
    },
    candidates: CANDIDATES,
    registryHas: (): boolean => false,
  };
}

/** One director tick with the accumulator funded to its `R-11.13` clamp. */
function tickAt(aliveEnemies: number): { requests: number; budget: number } {
  const state = createSpawnDirectorState("classic", 1);
  // `R-11.13` clamps the accumulator, so this is its maximum — a tick that cannot
  // afford a 1-point archetype is then impossible, and 0 requests can only be the
  // guard's doing.
  state.budget = SPAWN_BUDGET_BACKLOG_MAX;
  state.waveIndex = 1;
  const scratch = createSpawnDirectorScratch();
  const rng = createRngStreams(1234).STREAM_SIM;
  const requests = stepSpawnDirector(state, worldAt(aliveEnemies), 1, rng, scratch);
  return { requests, budget: state.budget };
}

/** One frame, taken by `seq` (`R-14.6`, `R-14.8`). */
function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}

/**
 * The rate this fixture measures the cap at. Hard reaches `MAX_ENEMIES_ALIVE` only above the shipped
 * `SPAWN_BASE_RATE` now that the ring spawns on the player, and the cap, not the rate, is the subject.
 */
const CAP_TEST_SPAWN_RATE = 0.8;

describe("R-11.14 — the concurrency guard is exercised end-to-end", () => {
  it("AT the cap: no spawn request is produced and the accumulator holds", () => {
    const atCap = tickAt(MAX_ENEMIES_ALIVE);
    expect(
      atCap.requests,
      `at MAX_ENEMIES_ALIVE=${MAX_ENEMIES_ALIVE} R-11.14 says no spawns occur`,
    ).toBe(0);
    // `R-11.14`: *"the accumulator holds (clamped)"* — points are deferred, never
    // banked past the clamp and never dropped. A guard that dropped them would
    // pass the line above while violating this one.
    expect(atCap.budget, "the accumulator must hold at its clamp, not drain").toBe(
      SPAWN_BUDGET_BACKLOG_MAX,
    );
  });

  it("BELOW the cap: spawn requests ARE produced (the other direction)", () => {
    const below = tickAt(MAX_ENEMIES_ALIVE - 1);
    expect(
      below.requests,
      `at MAX_ENEMIES_ALIVE-1=${MAX_ENEMIES_ALIVE - 1} the director must still spawn`,
    ).toBeGreaterThan(0);
    // The points were genuinely spent, not merely banked.
    expect(below.budget).toBeLessThan(SPAWN_BUDGET_BACKLOG_MAX);
  });

  it("one funded tick one below the cap spawns exactly one: its own requests count toward the cap", () => {
    // A funded tick can afford several 1-point spawns (the R-11.24 round burst
    // funds one). Each request already queued this tick is a future `Enemy` row,
    // so the second finds the cap reached and the population cannot overshoot.
    expect(tickAt(MAX_ENEMIES_ALIVE - 1).requests).toBe(1);
    expect(tickAt(MAX_ENEMIES_ALIVE - 3).requests).toBe(3);
  });

  it("the live path really reaches the cap, so the guard is reached by a real run", () => {
    // The two tests above inject a count, which is what makes them deterministic.
    // This one closes the loop: the **production** path genuinely produces a
    // population at the cap, so `SpawnSystem@300`'s guard input is that number
    // rather than a hard-coded `0`. Without this, "exercised
    // end-to-end" would rest only on a unit-level injection.
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 0xc1a5_51c0,
      mode: "classic",
      creatureId: "fix_creature",
      // Hard: at R-11.13's `SPAWN_BASE_RATE` a Normal region 1 peaks at 217 alive before its
      // waves end; on Hard (R-11.5) the director reaches the cap at tick 9,262 (D-569).
      difficulty: "Hard",
      answerLevelUps: true,
    });
    // Fixture condition (the same family as `keepStageWindowAlive` in
    // `tests/unit/sim/stage-wiring.test.ts` and the spawn-drain cap test's
    // script). The run is not immortal: the melee path reaches the player and the run
    // terminates at death + `R-7.8`'s 72-tick lockout — measured endings 6,539
    // and 4,480. From `RUN_RESULTS`,
    // `R-14.3`'s mask freezes the spawn systems, so this window's population
    // pinned at 78 on its way up. The cap, not survival, is this test's
    // subject, so the fixture scripts `R-7.5` invulnerability through the
    // production setter (one deterministic integer store write, no clock) and
    // every assertion below stays exactly as written — the cap is still
    // reached by the director's own spawns, measured at tick 9,262.
    const player = playerHandleOf(h.sim.world);
    if (player !== undefined) setInvulnerable(healthStoreFor(h.sim.world).recordFor(player), 1e12);
    const rate = LIVE_TUNING.spawnBaseRate;
    LIVE_TUNING.spawnBaseRate = CAP_TEST_SPAWN_RATE;
    try {
      while (h.sim.world.tick < 9900) h.step(1, { at: frame });
    } finally {
      LIVE_TUNING.spawnBaseRate = rate;
    }

    expect(enemiesAlive(h.sim.world), "a live Classic run must reach R-11.14's cap").toBe(
      MAX_ENEMIES_ALIVE,
    );
    // And at that population the accumulator is held at its clamp — the same
    // consequence the injected test asserts, now observed on the shipped path.
    expect(h.sim.world.budget.budget).toBe(SPAWN_BUDGET_BACKLOG_MAX);
  });
});
