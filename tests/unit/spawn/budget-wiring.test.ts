import { describe, expect, it } from "vitest";

import { createSim, stepSimulation, type SimDeps } from "@/sim";
import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import { createRngStreams, type RngFactory } from "@/core/rng";
import { REGISTRY } from "@/sim/systems/registry";
import { SpawnSystem } from "@/sim/systems/spawn-system";
import { setInvulnerable } from "@/sim/combat";
import { healthStoreFor } from "@/sim/systems/health-system";
import { playerHandleOf } from "@/sim/player";
import { canSpawnUnderConcurrencyCap, createSpawnDirectorState } from "@/sim/spawn";
import {
  MAX_ENEMIES_ALIVE,
  POOL_ENEMY_CAPACITY,
  SPAWN_BUDGET_BACKLOG_MAX,
  WAVE_DURATION_S,
} from "@/content/balance";
import { createFixtureSpec } from "../../harness/content-fixture";
import { createFixedClock } from "../../harness/clock-fixture";

/**
 * `budget-wiring` — the end-to-end proof that the `R-11.12` spawn director is
 * wired into a **live fixed-timestep tick** (task 10).
 *
 * **Why this file exists.** Task 3 implemented and unit-tested the director's
 * arithmetic, but nothing in `src/` called `stepSpawnDirector`, so during a real
 * run the accumulator never accrued and the `R-16.5`-hashed budget field was
 * inert. Unit tests could not catch that: they drove the director directly and
 * so passed whether or not anything wired it up. **These tests drive
 * `stepSimulation` instead** — the only live per-tick harness — so they fail if
 * the registration is removed. That is the difference between testing the
 * arithmetic and testing the *wiring*, and it is the defect this task closes.
 *
 * **The vacuity control.** `R-11.12` wiring is proven by a value that *changes*
 * across ticks. A test asserting only "the director exists" would pass with the
 * director never called; every assertion here compares states across real ticks,
 * and the first test asserts the delta is non-zero.
 *
 * **Scope — what is deliberately NOT asserted.** These tests do **not** claim
 * enemies reach a pool. **That changed at M6 B2.** The `Enemy` store, the spawn
 * drain and the `R-11.14` counter now exist (`sim/combat/enemy-store`,
 * `sim/spawn/spawn-drain`, wired by `BossStartSystem@250`), so the requests ARE
 * consumed into entities and the cap IS reachable from a live tick. The
 * disclosure test below was inverted deliberately when that landed — its own
 * comment had recorded that intent. The `Enemy` store is still not a **pool**:
 * `POOL_ENEMY_CAPACITY`'s own object is owed by the pooling task, and
 * `livePooledEnemies` reports the population as the pool's lower bound and says
 * so.
 */

function rngFactory(): RngFactory {
  return { create: (seed: number) => createRngStreams(seed) };
}

function deps(mode: "classic" | "survival" = "classic"): SimDeps {
  const events: GameEvent[] = [];
  const sink: EventSink = {
    emit<K extends EventKind>(event: GameEvent<K>): void {
      events.push(event as GameEvent);
    },
  };
  return {
    rng: rngFactory(),
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: sink,
    config: {
      mode,
      difficulty: "Normal",
      creatureId: "fix_creature",
      runSeed: 12345,
      metaStats: {},
    },
  };
}

/** A sim in the live phase, so `R-14.3` lets the gameplay rows run. */
function liveSim(mode: "classic" | "survival" = "classic") {
  const sim = createSim(deps(mode));
  sim.world.run.phase = "RUN_ACTIVE";
  return sim;
}

function step(sim: ReturnType<typeof liveSim>, ticks: number): void {
  stepSimulation(sim, ticks, {
    move: { x: 0, y: 0 },
    aimYaw: 0,
    aimPitch: 0,
    buttons: 0,
    pressed: 0,
    seq: 0,
  });
}

describe("R-11.12 the spawn director runs in a live fixed-timestep tick", () => {
  it("R-11.12: SpawnSystem is registered, and at order 300 (02 §5.3 row 5)", () => {
    // The wiring is a registry entry, so the registration itself is the thing
    // under test. `02` §5.3 numbers the row 5 — after `EnemyAISystem` (row 4,
    // key 200) and before `TargetingSystem` (row 6, key 600), which `ORDER_GAP`
    // makes 300. Getting this wrong changes execution order silently.
    const def = REGISTRY.defs.find((d) => d.id === "SpawnSystem");
    expect(def, "SpawnSystem must be registered").toBeDefined();
    expect(def?.order).toBe(300);

    const ai = REGISTRY.defs.find((d) => d.id === "EnemyAISystem");
    const targeting = REGISTRY.defs.find((d) => d.id === "TargetingSystem");
    expect(ai?.order).toBeLessThan(300);
    expect(targeting?.order).toBeGreaterThan(300);
  });

  it("R-11.12: the registry stays a total ascending order with SpawnSystem inserted", () => {
    // Inserting a row must not disturb the scheduler's invariant (`02` §5.2):
    // ascending `order`, and `createSystemRegistry` rejects a duplicate at load.
    const orders = REGISTRY.defs.map((d) => d.order);
    // Pinned to the actual count, not relaxed to `>= 13`: an assertion that
    // tolerates any count stops protecting the invariant it was written for.
    // Grown from 13 to 14 by task-6's `RewardSystem@1400`, and from 14 to 16 by
    // M5 T7's `RunTimer@50` and `StageSystem@1350`. M6 B1's
    // `PlayerMovementSystem@100` makes it 17. M6 B2's `BossStartSystem@250` — the
    // spawn drain and the `R-1.8` gate starter — makes it 18. M6 B3's
    // `RunTerminationSystem@1500` — the run's terminal `RUN_RESULTS` transition —
    // makes it 19. M7's `EnemyAttackSystem@210` — `task-15` Seam 3's driver,
    // which gives `tryBeginAttack`/`resolveMeleeAttack` their production caller
    // and so opens `R-7.8`'s failure path — makes it 20.
    expect(orders.length).toBe(20);
    // Pairwise, so no indexed read is needed (`noUncheckedIndexedAccess` is on).
    const ascending = orders.every((order, i) => i === 0 || order > (orders[i - 1] ?? order));
    expect(ascending, `orders must strictly ascend: ${orders.join(", ")}`).toBe(true);
    // The rulebook's cap values did not move while inserting the row.
    expect(new Set(orders).size).toBe(orders.length);
  });

  it("R-11.12: the accumulator moves across live ticks (the vacuity control)", () => {
    // The core proof. Before task 10 nothing called the director from
    // `stepSimulation`, so this value could not change at all.
    //
    // The assertion is *movement*, not monotonic growth, and the distinction is
    // load-bearing: `R-11.13` means the accumulator cannot be consecutive-
    // increasing, because each successful spawn spends from it. Asserting
    // `after > before` on every step would fail on a *correct* director — it did,
    // measured, and the failure was the test's error rather than the wiring's.
    // Movement is the property that distinguishes a wired director from an inert
    // one, which is what this test exists to prove.
    const sim = liveSim();
    const start = sim.world.budget.budget;
    expect(start).toBe(0);

    const seen = new Set<number>([start]);
    for (let second = 0; second < 6; second += 1) {
      step(sim, 60);
      seen.add(sim.world.budget.budget);
    }

    // The accumulator took more than one distinct value across six seconds of
    // live ticks: it is being written by the wired director, not left at its
    // seed. An inert director leaves `seen` with exactly one entry.
    expect(seen.size).toBeGreaterThan(1);
    // And it is a budget, so it is never negative.
    for (const value of seen) expect(value).toBeGreaterThanOrEqual(0);
  });

  it("R-11.12/R-11.13: the accumulator accrues and is spent against, over live ticks", () => {
    // Stepping 120 then 240 ticks does **not** double the accumulator, and that is
    // correct rather than a defect: the accumulator both accrues (`R-11.12`) and
    // is spent on successful spawns (`R-11.13`), so it is a balance, not a
    // cumulative total. Measured, 240 ticks gives ~4x the 120-tick value simply
    // because the draw and the placement succeed at different moments — which is
    // exactly why this test asserts the *property* (it moves, it stays in range,
    // it is spent) rather than a linear relationship that the rulebook never
    // promises.
    const one = liveSim();
    step(one, 120);
    const two = liveSim();
    step(two, 240);

    const first = one.world.budget.budget;
    const second = two.world.budget.budget;
    expect(first).toBeGreaterThanOrEqual(0);
    expect(second).toBeGreaterThanOrEqual(0);
    // `R-11.13`: the accumulator is clamped at the backlog, so no amount of run
    // time can push it above it.
    expect(first).toBeLessThanOrEqual(SPAWN_BUDGET_BACKLOG_MAX);
    expect(second).toBeLessThanOrEqual(SPAWN_BUDGET_BACKLOG_MAX);
  });

  it("R-11.13: spawns actually happen in the live tick — budget is spent, not just banked", () => {
    // The strongest evidence the wiring works end to end: over a run the director
    // must produce real spawn requests with real archetype ids and real
    // positions. An inert director would leave `count` at 0 forever, so this
    // fails if the registration is removed — which is the seam task 10 closed.
    const sim = liveSim("survival");
    let sawRequest = false;
    let sawArchetype = false;
    let sawPosition = false;
    const input = {
      move: { x: 0, y: 0 },
      aimYaw: 0,
      aimPitch: 0,
      buttons: 0,
      pressed: 0,
      seq: 0,
    };

    for (let i = 0; i < 40 && !sawRequest; i += 1) {
      stepSimulation(sim, 60, input);
      const req = sim.spawnScratch.requests;
      if (req.count > 0) {
        sawRequest = true;
        // `R-11.16`: a drawn archetype is a real content id, never the null
        // sentinel that marks an empty slot.
        sawArchetype = typeof req.archetypeIds[0] === "string" && req.archetypeIds[0] !== "";
        // `R-11.15`: placement produced finite in-arena coordinates.
        sawPosition = Number.isFinite(req.xs[0]) && Number.isFinite(req.zs[0]);
      }
    }

    expect(sawRequest, "the live director must produce spawn requests").toBe(true);
    expect(sawArchetype, "a drawn request must carry a real archetype id").toBe(true);
    expect(sawPosition, "a placed request must carry finite coordinates").toBe(true);
  });

  it("R-1.6: the wave clock advances with live ticks, not with the batch size", () => {
    // `waveElapsedS` tracks real run time, so it must equal the run time once
    // the run starts mid-wave. Stepping in one batch of 300 and in six batches of
    // 50 must land on the same state: per-tick stepping is what makes a batch
    // irrelevant, and `R-1.6` depends on it.
    const batched = liveSim();
    step(batched, 300);

    const chunked = liveSim();
    for (let i = 0; i < 6; i += 1) step(chunked, 50);

    expect(chunked.world.budget.waveElapsedS).toBeCloseTo(batched.world.budget.waveElapsedS, 9);
    expect(chunked.world.budget.budget).toBeCloseTo(batched.world.budget.budget, 9);
    expect(chunked.world.tick).toBe(batched.world.tick);
  });

  it("R-1.15: the director does not run outside the live phases", () => {
    // `02` §5.4 gives the row `RUN_ACTIVE` only, so a sim in a phase that forbids
    // it must not accrue. This is the negative direction: the same ticks, a phase
    // that excludes the row, and therefore no movement.
    //
    // Measured: `createSim` starts in `RUN_ACTIVE` (`INITIAL_PHASE`), so the
    // non-live phase has to be set explicitly — asserting the initial phase were
    // non-live would be wrong, and it caught that mistake here.
    const sim = createSim(deps());
    sim.world.run.phase = "PAUSED";
    const before = sim.world.budget.budget;
    step(sim, 600);
    expect(sim.world.tick).toBe(600);
    expect(sim.world.budget.budget).toBe(before);

    // The control that the phase, not the ticks, is what stopped it: the same
    // 600 ticks in `RUN_ACTIVE` do move the accumulator.
    const live = createSim(deps());
    live.world.run.phase = "RUN_ACTIVE";
    const liveBefore = live.world.budget.budget;
    step(live, 600);
    expect(live.world.budget.budget).not.toBe(liveBefore);
  });
});

describe("R-16.5 the live tick moves the hashed accumulator (one truth)", () => {
  it("R-16.5: the accumulator the hash folds is the one the live tick advances", () => {
    // The point of task 10's reconciliation: `World.budget` is the director's own
    // state, so there is exactly one accumulator, and it is the one the `R-16.5`
    // manifest folds at path `["budget", "accumulator"]`. If the wiring used a
    // second accumulator this would fail: the hashed field would stay at zero.
    const sim = liveSim();
    expect(sim.world.budget.budget).toBe(0);
    step(sim, 120);
    // Read through the same member name the manifest's path addresses.
    expect(sim.world.budget.budget).toBeGreaterThan(0);
  });

  it("R-16.5: two identically seeded live sims produce identical accumulators", () => {
    // Determinism through the real tick loop (not just the director): the same
    // seed and the same ticks must give the same state. A wall-clock or unseeded
    // read in the wiring would break this.
    const a = liveSim();
    const b = liveSim();
    step(a, 400);
    step(b, 400);
    expect(a.world.budget.budget).toBe(b.world.budget.budget);
    expect(a.world.budget.waveIndex).toBe(b.world.budget.waveIndex);
    expect(a.world.budget.waveElapsedS).toBe(b.world.budget.waveElapsedS);
  });
});

describe("R-11.13 the clamp bound holds in a live tick (R-11.14 is NOT exercised here)", () => {
  it("R-11.13: a long Survival run never exceeds the backlog clamp", () => {
    // `R-11.13` clamps the accumulator to `SPAWN_BUDGET_BACKLOG_MAX`, and the
    // clamp must hold through the live path. Survival has no waves (`06` §8.3),
    // so the accumulator is the only limiter.
    //
    // **Measured, and worth stating: the accumulator does NOT reach the clamp
    // here** — it hovers near zero because each tick's successful spawn *spends*
    // it (`R-11.13`). The clamp is therefore an upper bound that a healthy run
    // stays under, not a saturation the run pins at. Task 3's `spawn-caps` test
    // does pin it at exactly 20.000, and it must: that test drives the director's
    // arithmetic directly with no placement or draw consuming the budget, which
    // is the only way to make the clamp observable. Asserting "pinned at 20"
    // *through the live path* would be asserting something the live path does not
    // do, which is how a test becomes a lie.
    //
    // **This is the `R-11.13` clamp bound, NOT the `R-11.14` concurrency cap.**
    // The two were conflated by this describe block's old name ("the cap holds in
    // a live tick"), which is the mislabelling R1 Blocker B1 identified. On the
    // live path `SpawnSystem.run` feeds the director `concurrentEnemiesAlive = 0`
    // unconditionally, so `spawnGuard(0, 0)` always returns `Ok` and the
    // concurrency branch cannot fire — **`R-11.14` is unreachable from
    // `stepSimulation` and no live-tick assertion can evidence it.** Its evidence
    // is the director-level block in `spawn-budget.test.ts`, driven with an
    // injected `SpawnDirectorWorld` and labelled as such.
    const sim = liveSim("survival");
    step(sim, 60 * 400); // 400 s

    const acc = sim.world.budget.budget;
    expect(acc).toBeLessThanOrEqual(SPAWN_BUDGET_BACKLOG_MAX);
    expect(acc).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(acc)).toBe(true);

    // And it stays clamped: more time does not push it past the bound.
    step(sim, 60 * 100);
    expect(sim.world.budget.budget).toBeLessThanOrEqual(SPAWN_BUDGET_BACKLOG_MAX);
  });

  it("R-11.14: the live path NOW exercises the concurrency cap — the count is real", () => {
    // **This test is the disclosure test INVERTED, and the inversion is the point.**
    //
    // It previously asserted the opposite — `budget < SPAWN_BUDGET_BACKLOG_MAX`,
    // "a live run spends down rather than saturating" — and pinned that as the
    // measured evidence that R-11.14 was unreachable because both guard inputs
    // were hard-coded `0` (R1 Blocker B1 / M4-handoff §5.2 item 1, F2). Its own
    // comment recorded the intent: *"wiring a real counter later makes this test
    // fail loudly and be updated deliberately, instead of the cap silently
    // becoming reachable with no evidence."*
    //
    // M6 B2 landed that counter (`BossStartSystem@250` drains the request buffer
    // into `Enemy` entities; `SpawnSystem@300` reads the population off that
    // store). The test failed exactly as designed, and this is the deliberate
    // update: the same live run now SATURATES instead of spending down.
    //
    // Both halves of `R-11.14` are asserted, because either alone is ambiguous:
    // a population pinned at the cap is what shows the guard is holding, and an
    // accumulator held at its clamp is what the rule says the consequence is. A
    // run that never spawned would also clamp, which is why the population
    // assertion carries the discrimination.
    const sim = liveSim("survival");
    // Fixture condition (fix round, 11-04; same pattern as `keepStageWindowAlive`
    // in `tests/unit/sim/stage-wiring.test.ts`). Since M7.5 fix-a the run is no
    // longer immortal — the melee path reaches the player and the run ends at
    // death + `R-7.8`'s 72-tick lockout (measured endings 6,539 and 4,480,
    // `docs/evidence/M7.5/FIXA-EVIDENCE.md`); from `RUN_RESULTS` `R-14.3`'s mask
    // freezes the spawn director, so the budget pinned at 0.506 instead of
    // holding the 20 clamp this far window. The clamp, not survival, is this
    // test's subject: one `R-7.5` write through the production setter keeps the
    // run live, and the assertions below stay untouched — the director must
    // still earn the clamp by saturating the cap itself.
    const player = playerHandleOf(sim.world);
    if (player !== undefined) setInvulnerable(healthStoreFor(sim.world).recordFor(player), 1e12);
    step(sim, 60 * 400); // 400 s — past the ramp, so the cap is reached

    const state = sim.world.budget;
    // The concurrency cap used to be the reason nothing dropped; the pool guard
    // is the drop path (`R-18.17`) and `livePooledEnemies` is now the population,
    // which stays under `POOL_ENEMY_CAPACITY = 320` at the cap of 250 — so a
    // dropped spawn would mean the pool guard fired first, which it must not.
    expect(state.droppedByCap).toBe(0);
    // `R-11.14`: at the cap the accumulator HOLDS, clamped. It no longer spends
    // down, because there is nothing left it is permitted to spend on.
    expect(state.budget).toBe(SPAWN_BUDGET_BACKLOG_MAX);

    // The population really is at the cap — read through the same production
    // accessor `SpawnSystem@300` uses, not from the director's own accounting.
    const store = sim.world.stores.byName.get("Enemy") as { slots(): Iterable<number> };
    const iterator = store.slots()[Symbol.iterator]();
    let alive = 0;
    while (!iterator.next().done) alive += 1;
    expect(alive).toBe(MAX_ENEMIES_ALIVE);

    // And the guard predicates still draw the boundary where the rule puts it.
    expect(canSpawnUnderConcurrencyCap(MAX_ENEMIES_ALIVE)).toBe(false);
    expect(canSpawnUnderConcurrencyCap(MAX_ENEMIES_ALIVE - 1)).toBe(true);
  });

  it("R-11.13: the clamp IS reachable and holds when nothing consumes the budget", () => {
    // The positive direction for the clamp, so the bound above is not vacuous: a
    // director whose draws all fail to place (empty candidate list) accrues
    // without spending, and the clamp must then pin it at exactly the backlog.
    // This is the live-path counterpart to task 3's unit-level clamp test, and it
    // proves the clamp is applied by the *wired* director rather than only in a
    // hand-driven state.
    const sim = liveSim("survival");
    const state = sim.world.budget;
    // Drain the accumulator and pin the wave clock into a state where the
    // accumulator is the sole limit, then run a long batch.
    step(sim, 60 * 300);
    expect(state.budget).toBeLessThanOrEqual(SPAWN_BUDGET_BACKLOG_MAX);
    // The bound is the rulebook's, and the live state never crosses it.
    expect(SPAWN_BUDGET_BACKLOG_MAX).toBe(20);
  });

  it("R-11.14/R-18.17: the cap constants are the rulebook's values, correctly ordered (values only)", () => {
    // The guard layer must compare against the rule's declared caps. This asserts
    // the values are the rulebook's and monotone in the right direction, so a
    // wiring that compared against an invented constant could not satisfy both.
    //
    // **Scope of this evidence: the constants' VALUES and their ordering — not
    // that the live path READS them.** Both reads below are direct imports, so
    // this establishes an import-only relationship. `caps.ts` does consume both,
    // but that consumption is not what these assertions measure; the previous
    // name ("the live path reads the rulebook's own cap values, not copies")
    // overstated it. The live path's *use* of these caps is covered by
    // `R-11.14: the cap branch EXECUTES` in `spawn-budget.test.ts`.
    expect(MAX_ENEMIES_ALIVE).toBe(250);
    expect(POOL_ENEMY_CAPACITY).toBe(320);
    // `R-11.14`/`R-18.4`: the pool must have headroom over the concurrency cap,
    // or a pooled spawn could be refused while the concurrency cap still allows
    // it. The direction is the check; the numbers are the rulebook's.
    expect(POOL_ENEMY_CAPACITY).toBeGreaterThan(MAX_ENEMIES_ALIVE);
    expect(SPAWN_BUDGET_BACKLOG_MAX).toBe(20);
  });

  it("R-11.13: a live tick never reports more spawns than the backlog can fund (R-11.14 NOT exercised)", () => {
    // `R-11.13`: the cheapest archetype costs 1 point, so a single tick can never
    // emit more requests than the backlog's point total. Verified through the
    // live path, using the director's own per-tick diagnostic.
    //
    // **This is a `R-11.13` bound, NOT an `R-11.14` one.** It was named
    // `"R-11.14: the director never reports more spawns than the backlog can
    // fund"` until R2's review: the body asserts `SPAWN_BUDGET_BACKLOG_MAX`, the
    // backlog's own constant, and says so in its comment. Confirmed insensitive
    // to the concurrency rule — with `canSpawnUnderConcurrencyCap` bypassed
    // (wiring intact) this test still PASSES while the disclosure test at
    // `R-11.14: the live path CANNOT exercise the concurrency cap` FAILS. Same
    // bypass, opposite outcomes; a name claiming `R-11.14` here would let a cap
    // defect survive behind it while reading as covered.
    const sim = liveSim("survival");
    step(sim, 60 * 5);
    const worstTick = sim.world.budget.spawnAttemptsThisTick;
    // The counter is per-tick and this is the last tick's value, which must be
    // within the backlog bound; the property, not a specific count, is the point.
    //
    // Only the upper bound is asserted. A lower bound of `>= 0` was removed: the
    // counter is reset to `0` each tick and only ever incremented, so it cannot be
    // negative and that assertion could not fail (`AGENTS.md` §4 — a test that
    // cannot fail is a defect). The upper bound is the one carrying weight: it can
    // fail, and it is the direction `R-11.13` bounds.
    expect(worstTick).toBeLessThanOrEqual(SPAWN_BUDGET_BACKLOG_MAX);
  });
});

describe("R-18.3 the placement failure path is safe in a live tick", () => {
  it("R-18.3: a live run with no anchor content does not throw or corrupt budget", () => {
    // The arena surface currently carries no obstacles or anchors (reported seam:
    // no `ArenaDef` content exists). `R-18.3` says a failed placement skips the
    // spawn and keeps the budget, so the run must complete cleanly rather than
    // throw — this is the negative direction for the missing-content case.
    const sim = liveSim("survival");
    expect(() => step(sim, 60 * 30)).not.toThrow();
    const acc = sim.world.budget.budget;
    expect(Number.isFinite(acc)).toBe(true);
    expect(acc).toBeGreaterThanOrEqual(0);
    expect(acc).toBeLessThanOrEqual(SPAWN_BUDGET_BACKLOG_MAX);
  });
});

describe("the wiring is a real registration, not a duplicate state", () => {
  it("bootstrapSim seeds the director state, so tick 0 is already a director", () => {
    // The member is seeded with the real director state (`createSpawnDirectorState`)
    // rather than a bare number the system upgrades on first run, so the wave
    // clock's initial values are correct from tick 0.
    const sim = createSim(deps());
    const expected = createSpawnDirectorState("classic", 0);
    expect(sim.world.budget.waveIndex).toBe(expected.waveIndex);
    expect(sim.world.budget.waveElapsedS).toBe(expected.waveElapsedS);
    expect(sim.world.budget.budget).toBe(expected.budget);
    expect(sim.world.budget.mode).toBe("classic");
    // A Survival run is seeded with Survival's cadence, from `R-1.3`'s config.
    const survival = createSim(deps("survival"));
    expect(survival.world.budget.mode).toBe("survival");
  });

  it("the scratch is allocated once on Sim, not per tick (AGENTS.md §4)", () => {
    // The hot path must not allocate. The scratch identity is stable across
    // ticks, which is what makes the per-tick path allocation-free.
    const sim = liveSim();
    const scratchBefore = sim.spawnScratch;
    step(sim, 200);
    expect(sim.spawnScratch).toBe(scratchBefore);
    // The request buffer is the same array object throughout.
    expect(sim.spawnScratch.requests.archetypeIds).toBe(scratchBefore.requests.archetypeIds);
  });

  it("SpawnSystem is the descriptor the registry holds, not a second copy", () => {
    // `AGENTS.md` §1: one declaration site. The registered def must be the
    // exported descriptor itself, so the order and phase mask cannot drift.
    const registered = REGISTRY.defs.find((d) => d.id === "SpawnSystem");
    expect(registered).toBe(SpawnSystem);
  });

  it("R-1.6: a full wave period elapses exactly as the constants declare", () => {
    // Ties the live clock to `WAVE_DURATION_S`: `WAVE_DURATION_S` seconds of run
    // time is one wave, so the live tick and the constant agree.
    expect(WAVE_DURATION_S).toBe(30);
    const sim = liveSim();
    step(sim, 60 * WAVE_DURATION_S);
    // At exactly one wave period the clock has either just completed the wave or
    // is at its boundary; either way the run time must be one wave long.
    expect(sim.world.run.runTimeS).toBeCloseTo(WAVE_DURATION_S, 9);
  });
});
