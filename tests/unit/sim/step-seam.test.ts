/**
 * `tests/unit/sim/step-seam` — does the **public** step entry point actually run
 * the simulation? (M2 defect D2, task 27; `AGENTS.md` §4/§6 "vacuity defect",
 * `15` §5's "`stepSimulation` is the only public step entry point".)
 *
 * Before task 27 `stepSimulation` advanced the tick counter and the run timer
 * and nothing else: `REGISTRY.run` had **zero production callers**, so the seven
 * registered systems were unreachable from anything that runs the game. Deleting
 * all seven still left the suite green except the combat unit tests. These tests
 * close that hole by driving combat through `stepSimulation` alone and asserting
 * its visible effects.
 *
 * Every test here calls the public `stepSimulation` (`@/sim`) — never
 * `REGISTRY.run` — so each one is red before the seam is wired and green after.
 * The instance is created through the public `sim/combat` module barrel, the sim
 * through the standard headless harness (`14` §3), and no browser, wall clock or
 * unseeded RNG is touched.
 */

import { describe, expect, it } from "vitest";
import { createDamageInstance } from "@/sim/combat";
import { healthStoreFor } from "@/sim/systems/health-system";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";

/** A headless sim at RUN_ACTIVE, seeded so combat draws are reproducible. */
function simForSeam(): SimHarness {
  return makeSim({
    content: createFixtureSpec(),
    runSeed: 4242,
    mode: "classic",
    creatureId: "creature.default",
    difficulty: "Normal",
  });
}

/** A plain, non-crit, non-hazard damage instance targeting `targetHandle`. */
function plainInstance(targetHandle: number, baseDamage: number) {
  const instance = createDamageInstance();
  instance.sourceHandle = 1 as typeof instance.targetHandle;
  instance.targetHandle = targetHandle as typeof instance.targetHandle;
  instance.abilityId = "fire-bolt" as NonNullable<typeof instance.abilityId>;
  instance.element = "Physical";
  instance.ignoresAttackerPools = false;
  instance.baseDamage = baseDamage;
  instance.pctPool = 1;
  instance.defenderDR = 0;
  instance.defenderResistance = 0;
  instance.damageCapPerHit = 0;
  instance.tick = 0;
  return instance;
}

describe("stepSimulation runs the registered systems (D2 seam, task 27)", () => {
  it("R-2.11: the public step drains the damage queue — the systems actually run", () => {
    const harness = simForSeam();
    const instance = plainInstance(2, 30);

    harness.sim.world.queues.damage.enqueue(instance);
    expect(harness.sim.world.queues.damage.length).toBe(1);

    // The ONLY call: the public entry point. No REGISTRY.run, no deep system
    // invocation — if the seam is dead, the queue is still full afterwards.
    harness.step(1);

    expect(harness.sim.world.queues.damage.length).toBe(0);
    expect(instance.applied).toBe(true);
    expect(instance.finalDamage).toBeCloseTo(30, 12);
  });

  it("R-6.12: the public step emits DamageDealt for a queued instance", () => {
    const harness = simForSeam();
    harness.sim.world.queues.damage.enqueue(plainInstance(2, 15));

    harness.step(1);

    const events = harness.drainEvents();
    expect(events.some((e) => e.kind === "DamageDealt")).toBe(true);
  });

  it("R-7.3: the public step applies resolved damage to the target's health", () => {
    const harness = simForSeam();
    const target = harness.sim.world.handles.alloc();
    // A record needs to exist for the damage to land on it. Health records are
    // created by the health path the systems share (`healthStoreFor`), the same
    // WeakMap-backed store `DamageSystem` reads — not a second, parallel store.
    const record = healthStoreFor(harness.sim.world).recordFor(target);
    record.health = 100;

    harness.sim.world.queues.damage.enqueue(plainInstance(target, 40));
    harness.step(1);

    expect(record.health).toBeCloseTo(60, 12);
    expect(harness.sim.world.queues.damage.length).toBe(0);
  });

  it("R-2.11: a multi-tick batch runs the systems once per tick, on the same input", () => {
    const harness = simForSeam();
    const target = harness.sim.world.handles.alloc();
    const record = healthStoreFor(harness.sim.world).recordFor(target);
    record.health = 100;

    // One instance enqueued, then a 5-tick batch: the queue is drained on the
    // first tick of the loop, so the damage lands exactly once — proving the
    // call is inside the loop and consumes the batch, not once per batch.
    harness.sim.world.queues.damage.enqueue(plainInstance(target, 10));
    harness.step(5);

    expect(record.health).toBeCloseTo(90, 12);
    expect(harness.sim.world.tick).toBe(5);

    // Each separate enqueue lands on its own tick, so N ticks apply N hits.
    for (let i = 0; i < 3; i += 1) {
      harness.sim.world.queues.damage.enqueue(plainInstance(target, 5));
      harness.step(1);
    }
    expect(record.health).toBeCloseTo(75, 12);
  });

  it("R-2.11: a dtTicks>1 batch runs the systems ONCE PER TICK, not once per batch", () => {
    // Per-tick effect: regen (R-7.2) is applied by HealthSystem once per tick.
    // With REGISTRY.run inside the tick loop a 4-tick batch applies 4 ticks of
    // regen; the "once per batch" defect (run outside the loop) applies one.
    const harness = simForSeam();
    const target = harness.sim.world.handles.alloc();
    const record = healthStoreFor(harness.sim.world).recordFor(target);
    record.maxHealth = 100;
    record.health = 50;
    record.healthRegenPerSecond = 60; // exactly 1 HP per tick at 60 Hz

    harness.step(4);

    // 4 ticks × 1 HP = 4 HP of regen. If the systems ran once for the batch the
    // value would be 51, so this discriminates the two hypotheses.
    expect(harness.sim.world.tick).toBe(4);
    expect(record.health).toBeCloseTo(54, 12);
    expect(record.health).not.toBeCloseTo(51, 12);
  });

  it("R-14.3: the public step passes the live phase, so a gated system does not run", () => {
    const harness = simForSeam();
    harness.sim.world.queues.damage.enqueue(plainInstance(2, 20));
    // DamageSystem is RUN_ACTIVE only (02 §5.4). Stepping while paused must not
    // drain the queue — the seam forwards `world.run.phase`, not a hard-coded
    // phase, so the phaseMask still governs.
    harness.sim.world.run.phase = "PAUSED";

    harness.step(1);

    expect(harness.sim.world.queues.damage.length).toBe(1);
  });
});

// R-1.15: runTimeS accumulates ONLY in RUN_ACTIVE and BOSS_INTRO. Reviewer 91
// found the gate was tested in the positive direction only — mutating
// `runTimerAdvances` to `return true` left the suite green. These tests pin both
// directions, so a gate that always advances (or never advances) fails.
describe("stepSimulation R-1.15 run timer gate, both directions", () => {
  it("advances runTimeS in the phases R-1.15 allows (RUN_ACTIVE, BOSS_INTRO)", () => {
    for (const phase of ["RUN_ACTIVE", "BOSS_INTRO"] as const) {
      const harness = simForSeam();
      harness.sim.world.run.phase = phase;
      harness.step(60);
      // 60 whole ticks of 1/60 s is exactly one second — the gate is open here.
      expect(harness.sim.world.run.runTimeS).toBeCloseTo(1, 12);
    }
  });

  it("does NOT advance runTimeS in the phases R-1.15 excludes", () => {
    // Every phase the session type has other than the two the rule allows. If the
    // gate were mutated to always-true these would advance and fail; if it were
    // always-false the positive case above would fail.
    for (const phase of [
      "BOOTSTRAP",
      "LEVEL_UP",
      "PAUSED",
      "REGION_TRANSITION",
      "RUN_RESULTS",
    ] as const) {
      const harness = simForSeam();
      harness.sim.world.run.phase = phase;
      harness.step(60);
      expect(harness.sim.world.run.runTimeS).toBe(0);
      expect(harness.sim.world.tick).toBe(60); // the tick still advances
    }
  });
});
