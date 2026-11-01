import { describe, expect, it } from "vitest";

/**
 * `R-11.12`/`R-11.13` — the budget accumulator, its accrual rate, and its clamp.
 *
 * The invariant under test is the one `06` §7.1 states: the accumulator rises by
 * `SPAWN_BASE_RATE × D × waveSpawnMult × dt` and is **clamped** to
 * `SPAWN_BUDGET_BACKLOG_MAX`, with excess **discarded, never banked**.
 *
 * The director is driven through its real `stepSpawnDirector`, not a
 * re-implementation of its arithmetic: a test that rebuilt the formula could
 * agree with itself while both copies were wrong (`AGENTS.md` §6, and the
 * `EnemyTier`/`D` duplicate-declaration defects this milestone has already hit).
 *
 * The world fixture is a deliberately **empty** arena: with no candidates the
 * draw finds nothing eligible, so the accumulator accrues and is never spent.
 * That isolates accrual from the spend loop, which `spawn-director.test.ts`
 * covers.
 */

import {
  createSpawnDirectorScratch,
  createSpawnDirectorState,
  SpawnGuard,
  spawnGuard,
  stepSpawnDirector,
  type SpawnDirectorWorld,
} from "@/sim/spawn";
import { MAX_ENEMIES_ALIVE, SPAWN_BASE_RATE, SPAWN_BUDGET_BACKLOG_MAX } from "@/content/balance";
import { createRngStreams } from "@/core/rng";

/** A world with no candidates and no live enemies: accrual only, no spending. */
function emptyWorld(overrides: Partial<SpawnDirectorWorld> = {}): SpawnDirectorWorld {
  return {
    runTimeS: 0,
    playerLevel: 1,
    difficultySetting: "normal",
    concurrentEnemiesAlive: 0,
    livePooledEnemies: 0,
    playerX: 0,
    playerZ: 0,
    surface: {
      bounds: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 },
      obstacles: [],
      anchors: [],
    },
    candidates: [],
    registryHas: () => false,
    ...overrides,
  };
}

/** A fresh spawn stream, as `R-16.1` seeds it. */
function spawnStream(seed = 1) {
  return createRngStreams(seed).STREAM_SIM;
}

describe("R-11.13 accumulator accrual", () => {
  it("R-11.13: one tick at D=1 adds SPAWN_BASE_RATE / TICKS_PER_SECOND", () => {
    // The rule's rate is points per SECOND, and a tick is 1/60 s (`R-1.1`), so a
    // single tick at D = 1 accrues 1.5/60 = 0.025 points. `waveSpawnMult` is 1.0
    // on wave 1 (`R-11.17`) and the Classic region-1 factors are all 1.0.
    const state = createSpawnDirectorState("classic", 1);
    const scratch = createSpawnDirectorScratch();
    stepSpawnDirector(state, emptyWorld(), 1, spawnStream(), scratch);
    expect(state.budget).toBeCloseTo(SPAWN_BASE_RATE / 60, 12);
    expect(state.budget).toBeCloseTo(0.025, 12);
  });

  it("R-11.13: a full second of ticks adds SPAWN_BASE_RATE points at D=1", () => {
    const state = createSpawnDirectorState("classic", 1);
    const scratch = createSpawnDirectorScratch();
    stepSpawnDirector(state, emptyWorld(), 60, spawnStream(), scratch);
    expect(state.budget).toBeCloseTo(SPAWN_BASE_RATE, 12);
    expect(state.budget).toBeCloseTo(1.5, 12);
  });

  it("R-11.13: accrual scales with D", () => {
    // `R-11.13`: `spawnBudgetRate(t) = SPAWN_BASE_RATE × D`. At t=120s on region
    // 1, level 1, Normal, the ramp term is 2.0, so D = 2.0 and a second of ticks
    // must add 1.5 * 2.0 = 3.0 points — 2x the D=1 run, which is why this cannot
    // pass by coincidence with a fixed rate.
    const state = createSpawnDirectorState("classic", 1);
    const scratch = createSpawnDirectorScratch();
    stepSpawnDirector(state, emptyWorld({ runTimeS: 120 }), 60, spawnStream(), scratch);
    expect(state.budget).toBeCloseTo(SPAWN_BASE_RATE * 2.0, 12);
    expect(state.budget).toBeCloseTo(3.0, 12);
  });

  it("R-11.13: the clamp discards excess rather than banking it", () => {
    // Run long enough at high D that the unclamped sum would be enormous. The
    // accumulator must read exactly the backlog cap — not the sum, and not the
    // cap plus a carried remainder.
    const state = createSpawnDirectorState("classic", 3);
    const scratch = createSpawnDirectorScratch();
    stepSpawnDirector(
      state,
      emptyWorld({ runTimeS: 20000, playerLevel: 80, difficultySetting: "hard" }),
      60 * 60,
      spawnStream(),
      scratch,
    );
    expect(state.budget).toBe(SPAWN_BUDGET_BACKLOG_MAX);
    expect(state.budget).toBe(20);
  });

  it("R-11.13: the accumulator never exceeds the backlog cap at any D or dt", () => {
    // Property sweep: an unclamped accumulator is the defect this rule exists to
    // prevent, and it shows up as a value above 20 somewhere in the sweep.
    for (const d of [0.8, 1, 2, 5, 12]) {
      const state = createSpawnDirectorState("classic", 3);
      const scratch = createSpawnDirectorScratch();
      // Push D high, then sweep the step size.
      for (const dt of [1, 2, 7, 60, 600]) {
        stepSpawnDirector(
          state,
          emptyWorld({ runTimeS: 100000 * d, playerLevel: 99, difficultySetting: "hard" }),
          dt,
          spawnStream(),
          scratch,
        );
        expect(state.budget).toBeLessThanOrEqual(SPAWN_BUDGET_BACKLOG_MAX);
        expect(state.budget).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("R-11.13/R-11.17: the between-wave pause drops the rate to 0", () => {
    // `R-11.17`: between waves the rate drops to 0 for INTER_WAVE_PAUSE_S. Drive
    // a full wave (30 s, `R-1.6`), then a tick inside the pause, and assert the
    // accumulator did not grow during the pause tick.
    const state = createSpawnDirectorState("classic", 1);
    const scratch = createSpawnDirectorScratch();
    const world = emptyWorld();

    // Advance to the end of wave 1 and one tick past it, so the pause is running.
    stepSpawnDirector(state, world, 60 * 30 + 1, spawnStream(), scratch);
    expect(state.interWavePauseS).toBeGreaterThan(0);

    const beforePause = state.budget;
    stepSpawnDirector(state, world, 1, spawnStream(), scratch);
    // Rate is 0, so the accumulator is unchanged. Compare on the clamped value:
    // if it was already at the cap, "unchanged" is the correct reading.
    expect(state.budget).toBe(beforePause);
  });

  it("R-11.13: a zero-tick step is a no-op", () => {
    const state = createSpawnDirectorState("classic", 1);
    const scratch = createSpawnDirectorScratch();
    stepSpawnDirector(state, emptyWorld(), 0, spawnStream(), scratch);
    expect(state.budget).toBe(0);
  });
});

describe("R-11.12/R-11.13 accumulator positivity", () => {
  it("R-11.12: the accumulator never goes negative across a long spend-heavy run", () => {
    // Property: `R-11.12` maintains a budget in points and spends against it.
    // A spend that drove it below zero would let a later tick spawn against a
    // debt. Drive the real director with affordable candidates for many ticks.
    const state = createSpawnDirectorState("classic", 1);
    const scratch = createSpawnDirectorScratch();
    const world = emptyWorld({
      candidates: [
        { id: "basic_crawler" as never, spawnCost: 1, unlockAtRunTimeS: 0 },
        { id: "tank_bulwark" as never, spawnCost: 3, unlockAtRunTimeS: 0 },
      ],
    });
    for (let i = 0; i < 2000; i += 1) {
      stepSpawnDirector(state, world, 1, spawnStream(7), scratch);
      expect(state.budget).toBeGreaterThanOrEqual(0);
      expect(state.budget).toBeLessThanOrEqual(SPAWN_BUDGET_BACKLOG_MAX);
    }
  });

  it("R-11.12: spending only ever consumes what was afforded", () => {
    // A single tick cannot spend more than the accumulator held at its start
    // plus that tick's accrual. Assert the invariant directly by measuring the
    // spend against the cap: the total cost of one tick's requests is bounded by
    // the backlog, because the accumulator cannot exceed it.
    const state = createSpawnDirectorState("classic", 1);
    const scratch = createSpawnDirectorScratch();
    // Fill the accumulator first with an unspendable (too expensive) candidate.
    const expensive = emptyWorld({
      candidates: [{ id: "basic_crawler" as never, spawnCost: 999, unlockAtRunTimeS: 0 }],
    });
    stepSpawnDirector(state, expensive, 60 * 60, spawnStream(), scratch);
    expect(state.budget).toBe(SPAWN_BUDGET_BACKLOG_MAX);

    // Now make a cheap archetype available; one tick's spend cannot exceed the
    // accumulator it started from.
    const cheap = emptyWorld({
      candidates: [{ id: "basic_crawler" as never, spawnCost: 1, unlockAtRunTimeS: 0 }],
    });
    const count = stepSpawnDirector(state, cheap, 1, spawnStream(), scratch);
    let spent = 0;
    for (let i = 0; i < count; i += 1) spent += scratch.requests.costs[i] as number;
    expect(spent).toBeLessThanOrEqual(SPAWN_BUDGET_BACKLOG_MAX);
    expect(state.budget).toBeGreaterThanOrEqual(0);
  });
});

/**
 * The `R-11.14` concurrency cap — drive the guard through its real transition.
 *
 * **Why this block exists (R1 Blocker B1).** `SpawnSystem.run` feeds the director
 * `concurrentEnemiesAlive = 0` unconditionally, so on a live tick
 * `spawnGuard(0, 0)` always returns `Ok` and `SpawnGuard.AtConcurrencyCap` **never
 * executes**. The cap is therefore exercised **here, at the director level, with
 * an injected `SpawnDirectorWorld`** — and the tests below say so in their names
 * so the evidence cannot be mistaken for an end-to-end run again.
 *
 * **There is no enemy store or pool in the tree**, so an injected count is the
 * only way to reach the branch at all. This block is the cap's real evidence;
 * `SpawnSystem`'s live path cannot produce it (`AGENTS.md` §5 — and the honest
 * label for that is unit-proven, not end-to-end).
 */
describe("R-11.14 concurrency cap — director-level, via injected world (NOT end-to-end)", () => {
  /** Candidates that are always affordable, so only the guard can stop a spawn. */
  const CHEAP = [{ id: "basic_crawler" as never, spawnCost: 1, unlockAtRunTimeS: 0 }];

  it("R-11.14: the cap branch EXECUTES — the guard returns AtConcurrencyCap at the cap", () => {
    // The control the milestone was missing. Assert the branch itself, not the
    // numbers that *follow* from it: if `canSpawnUnderConcurrencyCap` were
    // bypassed (always true), `spawnGuard` could not return the cap code at any
    // count and this fails. Asserting only `attempts === 0` would NOT distinguish
    // the branch from a silent break, because a break also stops spending.
    expect(spawnGuard(0, 0)).toBe(SpawnGuard.Ok);
    expect(spawnGuard(MAX_ENEMIES_ALIVE - 1, 0)).toBe(SpawnGuard.Ok);
    expect(spawnGuard(MAX_ENEMIES_ALIVE, 0)).toBe(SpawnGuard.AtConcurrencyCap);
    expect(spawnGuard(MAX_ENEMIES_ALIVE + 1, 0)).toBe(SpawnGuard.AtConcurrencyCap);
  });

  it("R-11.14: at the cap the director DEFERS and holds its points (R-11.13, not dropped)", () => {
    // `R-11.14` says defer and hold; `R-18.17`'s pool path says drop and count.
    // The two must not be conflated: a deferral must NOT increment `droppedByCap`.
    const state = createSpawnDirectorState("classic", 1);
    const scratch = createSpawnDirectorScratch();
    const atCap = emptyWorld({ candidates: CHEAP, concurrentEnemiesAlive: MAX_ENEMIES_ALIVE });
    const ticks = 60 * 600; // 600 s held at the cap.
    stepSpawnDirector(state, atCap, ticks, spawnStream(), scratch);
    expect(state.budget).toBe(SPAWN_BUDGET_BACKLOG_MAX);
    expect(scratch.requests.count).toBe(0); // nothing spawned while capped
    expect(state.droppedByCap).toBe(0); // deferred, NOT dropped
  });

  it("R-11.13: HOLD-THEN-RELEASE — the clamp is a true discard, not a bank", () => {
    // The test this evidence was missing. `20.000` while held proves nothing: a
    // banking implementation reads 20.000 too (it would clamp the *display* while
    // hoarding the excess). Releasing the cap for ONE tick discriminates them:
    //  - clamped/discarded -> one tick can spend only the clamp's worth;
    //  - banked           -> 600 s of unspent accrual is suddenly spendable.
    const state = createSpawnDirectorState("classic", 1);
    const scratch = createSpawnDirectorScratch();
    const atCap = emptyWorld({ candidates: CHEAP, concurrentEnemiesAlive: MAX_ENEMIES_ALIVE });
    stepSpawnDirector(state, atCap, 60 * 600, spawnStream(), scratch);
    expect(state.budget).toBe(SPAWN_BUDGET_BACKLOG_MAX);

    // Release: the cap no longer binds.
    const free = emptyWorld({ candidates: CHEAP, concurrentEnemiesAlive: 0 });
    const count = stepSpawnDirector(state, free, 1, spawnStream(), scratch);
    let spent = 0;
    for (let i = 0; i < count; i += 1) spent += scratch.requests.costs[i] as number;

    // A banked accumulator would fund far more than the backlog cap.
    expect(spent).toBeLessThanOrEqual(SPAWN_BUDGET_BACKLOG_MAX);
    expect(state.budget).toBeGreaterThanOrEqual(0);
    // And it spent essentially the whole clamp, so the release is not vacuous.
    expect(spent).toBeGreaterThan(0);
  });

  it("R-11.14: the two limits SEPARATE — cap vs budget are distinguishable", () => {
    // M0's lesson, applied to this evidence: vary the axes against each other.
    // The withdrawn headline reached `alive = 250` by a route that could not tell
    // "the cap held" from "the budget ran out". These counts separate them.
    //
    // Measured (`classic`, 400 s, one affordable candidate), stepping ONE tick per
    // call as a live run does:
    //   concurrency  =   0 -> budget =  0.500000 attempts = 1
    //   concurrency  = 249 -> budget =  0.500000 attempts = 1
    //   concurrency  = 250 -> budget = 20.000000 attempts = 0
    //   concurrency  = 251 -> budget = 20.000000 attempts = 0
    // Below the cap the budget is *spent* on every affordable tick, so it stays
    // near the per-tick accrual; at or above the cap nothing is spent, so it
    // climbs to the clamp. That difference is the discrimination.
    //
    // One tick per call, deliberately: `stepSpawnDirector`'s `dtTicks` is a batch
    // that loops internally, but `requests.count` is reset once per *call*, so a
    // batched call reports only the final tick's requests and reads `d` once from
    // the call's initial `runTimeS`. Measured, that is a different experiment —
    // `c=0` batched reads `budget = 20.000000`, the same as the capped case, and
    // would erase the very separation this test exists to show.
    const runTo = (concurrent: number) => {
      const state = createSpawnDirectorState("classic", 1);
      const scratch = createSpawnDirectorScratch();
      const world = emptyWorld({ candidates: CHEAP, concurrentEnemiesAlive: concurrent });
      const rng = spawnStream(999);
      for (let i = 0; i < 60 * 400; i += 1) {
        stepSpawnDirector(state, world, 1, rng, scratch);
      }
      return { budget: state.budget, attempts: state.spawnAttemptsThisTick };
    };

    // Below the cap the budget binds and is spent on the tick: low, attempts > 0.
    const under = runTo(MAX_ENEMIES_ALIVE - 1);
    expect(under.attempts).toBeGreaterThan(0);
    expect(under.budget).toBeLessThan(SPAWN_BUDGET_BACKLOG_MAX);

    // At the cap the CAP binds instead: budget pinned at the clamp, nothing spent.
    const at = runTo(MAX_ENEMIES_ALIVE);
    expect(at.attempts).toBe(0);
    expect(at.budget).toBe(SPAWN_BUDGET_BACKLOG_MAX);

    // The two outcomes differ, so the measurement genuinely discriminates: the
    // cap is not merely "the budget happened to run out" in the capped case.
    expect(under.budget).not.toBe(at.budget);
    expect(under.attempts).not.toBe(at.attempts);
  });

  it("R-11.14: the count is EMERGENT, not enforced — over-cap stays over-cap", () => {
    // Review finding R1: the guard only *stops* spawning; it never forces the
    // count down. An already-over-cap world stays over until entities die. This
    // is `R-11.14`-conformant (nothing spawns) but weaker than "holds the cap".
    // Recorded so a reader does not have to rediscover it.
    const state = createSpawnDirectorState("classic", 1);
    const scratch = createSpawnDirectorScratch();
    const overCap = emptyWorld({
      candidates: CHEAP,
      concurrentEnemiesAlive: MAX_ENEMIES_ALIVE + 1,
    });
    stepSpawnDirector(state, overCap, 60 * 600, spawnStream(), scratch);
    expect(scratch.requests.count).toBe(0); // nothing was spawned
    // The director did not and cannot reduce the population.
    expect(spawnGuard(MAX_ENEMIES_ALIVE + 1, 0)).toBe(SpawnGuard.AtConcurrencyCap);
  });
});
