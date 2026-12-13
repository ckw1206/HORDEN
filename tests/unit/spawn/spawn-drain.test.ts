/**
 * `spawn-drain` — the drain step that realises `SpawnSystem`'s request buffer as
 * entities, and the `R-11.14` counter derived from the store it writes.
 *
 * **What these tests exist to catch.** Without the drain,
 * `stepSpawnDirector` fills `SpawnRequestBuffer` and **nothing consumes it**:
 * `bossEncountersFor(world)` would return `[]` in every run and both `R-11.14`
 * guard inputs would be `0`, so the cap could never fire. A test that drives the
 * director directly passes regardless, because the arithmetic is not the part
 * at risk — the *drain* is. Every test here therefore drives
 * **`stepSimulation`**, the only live per-tick harness.
 *
 * **Both directions, per `AGENTS.md` §6.** The consumption test asserts the buffer
 * is empty after a live tick **and** that the production drain empties a buffer
 * that is genuinely non-empty — because "it is empty" alone is also true of a
 * director that never writes anything, so an empty-buffer assertion on its own
 * cannot distinguish a working drain from an inert director.
 */

import { LIVE_TUNING } from "@/content/tuning";
import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import { MAX_ENEMIES_ALIVE, SPAWN_BUDGET_BACKLOG_MAX } from "@/content/balance";
import { drainSpawnRequests } from "@/sim/spawn";
import { aiRecordsFor } from "@/sim/ai/enemy-movement-system";
import { setInvulnerable } from "@/sim/combat";
import { healthStoreFor } from "@/sim/systems/health-system";
import { playerHandleOf } from "@/sim/player";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

/** One frame, taken by `seq` (`R-14.6`, `R-14.8`). */
function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}

const TAPE = { at: frame };

/** A live Classic sim, driven through the real `stepSimulation` path. */
function liveSim(seed = 0xc1a5_51c0, difficulty: "Normal" | "Hard" = "Normal"): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty,
    answerLevelUps: true,
  });
}

/** The `Enemy` store's live population, read through the store the drain writes. */
function enemyCount(harness: SimHarness): number {
  const store = harness.sim.world.stores.byName.get("Enemy") as
    { slots(): Iterable<number> } | undefined;
  if (store === undefined) return 0;
  const iterator = store.slots()[Symbol.iterator]();
  let count = 0;
  while (!iterator.next().done) count += 1;
  return count;
}

/**
 * The rate this fixture measures the cap at. Hard reaches `MAX_ENEMIES_ALIVE` only above the shipped
 * `SPAWN_BASE_RATE` now that the ring spawns on the player, and the cap, not the rate, is the subject.
 */
const CAP_TEST_SPAWN_RATE = 0.8;

describe("the spawn drain realises requests as entities", () => {
  it("the Enemy store exists in a live world and exposes the fold surface", () => {
    // `02` §4.4 declares the store and §7.4.1 marks it `=hashed`. The register
    // classifies it `built`; this asserts the store is actually constructed rather than only being
    // written down. The `{ slots(), get() }` pair is what `asHashableStore`
    // (and `tests/determinism/combat-state-hash.test.ts`) requires of a `built`
    // store, so its absence would make STORE_STATUS a false claim.
    const h = liveSim();
    const store = h.sim.world.stores.byName.get("Enemy") as
      { slots?: unknown; get?: unknown } | undefined;
    expect(store, "createM2ComponentStores must construct the Enemy store").toBeDefined();
    expect(typeof store?.slots).toBe("function");
    expect(typeof store?.get).toBe("function");
  });

  it("the drain consumes the buffer — and the counterfactual shows it was non-empty", () => {
    // The discriminating experiment, both directions in ONE test so the two halves
    // cannot be satisfied by different setups.
    //
    //   HYPOTHESIS A (the drain exists and consumes): a live tick leaves
    //     `requests.count === 0` AND the requests became entities.
    //   HYPOTHESIS B (no drain): `requests.count` holds the director's output and
    //     no entities exist. Expected value under B is a POSITIVE count, so it
    //     cannot coincide with A's 0.
    //
    // The control is the second half below: the production drain is handed a
    // buffer that is genuinely non-empty and must empty it. Without that control,
    // `count === 0` would also hold on a world whose director never spawned.

    // --- Direction 1: the live path drains, and entities appear. --------------
    const live = liveSim();
    let sawEnemy = false;
    for (let i = 0; i < 400 && !sawEnemy; i += 1) {
      live.step(1, TAPE);
      if (enemyCount(live) > 0) sawEnemy = true;
    }
    expect(sawEnemy, "the drain must realise entities within 400 live ticks").toBe(true);
    // Hypothesis A: the buffer the director filled is empty at the tick boundary —
    // it was consumed in the same tick it was filled.
    expect(live.sim.spawnScratch.requests.count).toBe(0);

    // --- Direction 2 (the control): a NON-EMPTY buffer is emptied by the drain.
    // Same world, same production function, but the buffer is filled by hand so
    // the input to the drain is provably non-empty. Under hypothesis B this count
    // would survive; under A it is zeroed.
    const control = liveSim();
    const requests = control.sim.spawnScratch.requests;
    requests.count = 2;
    requests.archetypeIds[0] = "basic_crawler" as never;
    requests.xs[0] = 1;
    requests.ys[0] = 0;
    requests.zs[0] = 1;
    requests.costs[0] = 1;
    requests.promotions[0] = 0;
    requests.usedAnchor[0] = false;
    requests.archetypeIds[1] = "basic_crawler" as never;
    requests.xs[1] = 2;
    requests.ys[1] = 0;
    requests.zs[1] = 2;
    requests.costs[1] = 1;
    requests.promotions[1] = 0;
    requests.usedAnchor[1] = false;

    // Prove the input really is non-empty before draining — the control variable
    // varies the thing it claims to vary.
    expect(requests.count).toBe(2);
    const before = enemyCount(control);

    const realised = drainSpawnRequests(control.sim.world, requests, control.sim.spawnDrainScratch);

    expect(realised, "both hand-filled requests must be realised").toBe(2);
    expect(requests.count, "the drain must consume the buffer").toBe(0);
    expect(enemyCount(control) - before, "two requests must become two entities").toBe(2);
  });

  it("the drain is idempotent within a tick — a second drain realises nothing", () => {
    // Guards the shape of the consumption: `count` is zeroed, so a second call in
    // the same tick cannot double-realise the same requests into four entities.
    const h = liveSim();
    const requests = h.sim.spawnScratch.requests;
    requests.count = 1;
    requests.archetypeIds[0] = "basic_crawler" as never;
    requests.xs[0] = 0;
    requests.ys[0] = 0;
    requests.zs[0] = 0;
    requests.costs[0] = 1;
    requests.promotions[0] = 0;
    requests.usedAnchor[0] = false;

    const first = drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch);
    const second = drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch);
    expect(first).toBe(1);
    expect(second, "the second drain must find an empty buffer").toBe(0);
  });

  it("R-11.14: the live population climbs across a run and never exceeds the cap", () => {
    // The counter is REAL, not a constant: before the drain it was hard-coded `0`
    // and could not move at all. Movement plus the bound, because a counter that
    // merely moved would not prove the rule is reachable.
    const h = liveSim();
    // Fixture condition (as in the cap test below): with the enemies' real
    // velocity (R-11.8) and difficulty stat scaling (R-11.6) a zero-tape run dies
    // before tick 1800, and from RUN_RESULTS R-14.3's mask freezes the spawn
    // systems, so the population stops climbing. The subject is the live
    // counter, not survival, so R-7.5 invulnerability is scripted through the
    // production setter.
    const player = playerHandleOf(h.sim.world);
    if (player !== undefined) setInvulnerable(healthStoreFor(h.sim.world).recordFor(player), 1e12);
    const counts: number[] = [];
    for (const target of [600, 1800, 3600]) {
      while (h.sim.world.tick < target) h.step(1, TAPE);
      counts.push(enemyCount(h));
    }

    expect(counts[1]).toBeGreaterThan(counts[0]!);
    expect(counts[2]).toBeGreaterThan(counts[1]!);
    for (const count of counts) {
      expect(count).toBeLessThanOrEqual(MAX_ENEMIES_ALIVE);
    }
  });

  it("R-11.14: the cap is REACHED in a live run and the accumulator holds clamped there", () => {
    // The end-to-end statement that `R-11.14` is *exercised*, not merely
    // implemented. At the cap the rule says *"no spawns occur and the accumulator
    // holds (clamped)"* — at `SPAWN_BUDGET_BACKLOG_MAX`. Both observable
    // consequences are asserted together because either alone is ambiguous:
    // a budget at its clamp is ALSO what a run that never spawns produces, so the
    // population sitting at exactly the cap is what shows the clamp is a
    // consequence of the cap rather than of an inert director.
    // Hard: at R-11.13's `SPAWN_BASE_RATE` a Normal region 1 peaks at 217 alive before its
    // waves end; on Hard (R-11.5) the population reaches the cap (D-569).
    const h = liveSim(0xc1a5_51c0, "Hard");
    // Fixture condition (see the note in
    // `tests/unit/sim/stage-wiring.test.ts`'s `keepStageWindowAlive`): a zero-tape run dies at the measured
    // death deadline (~tick 4408, terminal at 4480 after `R-7.8`'s lockout),
    // and from `RUN_RESULTS` `R-14.3`'s mask freezes the spawn systems — the
    // population this window measures stops at 78 on its way to the cap. The
    // cap, not survival, is this test's subject, so the fixture scripts `R-7.5`
    // invulnerability through the production setter (one deterministic integer
    // write) and keeps every assertion below exactly as it was: measured at
    // 9900 ticks, the population reaches `MAX_ENEMIES_ALIVE` (250) at tick
    // 9262 — 78 was the cap test cut short by death, not a director that never
    // spawns — and the banked budget sits clamped at `SPAWN_BUDGET_BACKLOG_MAX`.
    const player = playerHandleOf(h.sim.world);
    if (player !== undefined) setInvulnerable(healthStoreFor(h.sim.world).recordFor(player), 1e12);
    const rate = LIVE_TUNING.spawnBaseRate;
    LIVE_TUNING.spawnBaseRate = CAP_TEST_SPAWN_RATE;
    try {
      while (h.sim.world.tick < 9900) h.step(1, TAPE);
    } finally {
      LIVE_TUNING.spawnBaseRate = rate;
    }

    expect(enemyCount(h), "the population must reach R-11.14's cap in a live run").toBe(
      MAX_ENEMIES_ALIVE,
    );
    expect(h.sim.world.budget.budget).toBe(SPAWN_BUDGET_BACKLOG_MAX);
  });

  // --- The refusal paths must still refuse (`AGENTS.md` §6). ---
  //
  // The per-request body has two side effects beyond the `Health` row: a
  // `Transform` row and an `attachEnemy` call. A refusal that
  // still wrote either would be a worse defect than the one the seam closes — an
  // entity that does not exist leaving an AI record, or a position, behind.
  // These assert the refusals did NOT acquire those side effects.

  it("task-15 Seam 2: an unknown archetype is refused and leaves no AI record", () => {
    const h = liveSim();
    const requests = h.sim.spawnScratch.requests;
    requests.count = 2;
    // A catalogue id this content does not declare, then a real one, so the
    // refusal and the success are distinguishable in one drain call.
    requests.archetypeIds[0] = "no_such_archetype" as never;
    requests.xs[0] = 10;
    requests.ys[0] = 0;
    requests.zs[0] = 10;
    requests.costs[0] = 1;
    requests.promotions[0] = 0;
    requests.usedAnchor[0] = false;
    requests.archetypeIds[1] = "basic_crawler" as never;
    requests.xs[1] = 11;
    requests.ys[1] = 0;
    requests.zs[1] = 11;
    requests.costs[1] = 1;
    requests.promotions[1] = 0;
    requests.usedAnchor[1] = false;

    const before = enemyCount(h);
    const recordsBefore = aiRecordsFor(h.sim.world).filter(Boolean).length;

    const realised = drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch);

    expect(realised, "only the known archetype may be realised").toBe(1);
    expect(h.sim.spawnDrainScratch.refusedUnknownArchetype, "the refusal is counted").toBe(1);
    // One entity, one record — the refused request contributed neither.
    expect(enemyCount(h) - before).toBe(1);
    expect(
      aiRecordsFor(h.sim.world).filter(Boolean).length - recordsBefore,
      "the refused request must leave no AI record behind",
    ).toBe(1);
  });

  it("task-15 Seam 2: a world with no Enemy store realises nothing and creates no records", () => {
    // The other refusal: the store whose absence is a named register state, not a
    // per-tick fault. The drain must realise nothing *and* must not reach
    // `attachEnemy` on the way — an AI record for an entity that was never created
    // would be invisible to every other test in this file.
    const h = liveSim();
    const requests = h.sim.spawnScratch.requests;
    requests.count = 1;
    requests.archetypeIds[0] = "basic_crawler" as never;
    requests.xs[0] = 0;
    requests.ys[0] = 0;
    requests.zs[0] = 0;
    requests.costs[0] = 1;
    requests.promotions[0] = 0;
    requests.usedAnchor[0] = false;

    // A host that exposes the store map but no store at all — the structural shape
    // `SpawnDrainWorld` allows, so this exercises the drain's own guard rather than
    // a type error.
    const stripped = {
      handles: h.sim.world.handles,
      stores: { byName: { get: (): unknown => undefined } },
      tick: h.sim.world.tick,
      enemyAi: h.sim.world.enemyAi,
    };
    const recordsBefore = aiRecordsFor(h.sim.world).filter(Boolean).length;

    const realised = drainSpawnRequests(stripped, requests, h.sim.spawnDrainScratch);

    expect(realised, "no Enemy store means nothing is realised").toBe(0);
    expect(requests.count, "the buffer is still consumed").toBe(0);
    expect(
      aiRecordsFor(h.sim.world).filter(Boolean).length,
      "no entity was created, so no AI record may exist",
    ).toBe(recordsBefore);
  });
});
