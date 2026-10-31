/**
 * `tests/determinism/combat-state-hash` — the decisive D3 check: does a **combat
 * state change made through the public `stepSimulation`** move the `R-16.5`
 * hash? (task 28; `02` §7.4's "a store that affects a future tick but is not
 * hashed lets two runs diverge while the replay test still passes".)
 *
 * **What this test closes.** Before task 28 the combat systems held health in
 * per-`World` `WeakMap`s and `world.stores.byName` was constructed empty, so the
 * fold iterated `HASH_STORE_ORDER` and found nothing: `stateHash` folded only the
 * tick, run state and RNG. Two runs could diverge in any combat store and the
 * hash would not notice. This test drives damage through the public step and
 * asserts the hash differs from **the same world undamaged at the same tick** —
 * red before task 28, green after.
 *
 * **Why the comparison holds the tick constant.** Two different ticks always hash
 * differently (step 1 folds `tick`), so a before/after-hash comparison across a
 * step would pass with the store fold deleted — a vacuous test. Both worlds here
 * are stepped by the same number of ticks; the ONLY difference is the combat
 * state, so a coincident pair of hashes means the fold is blind to it.
 *
 * Determinism (`14` §3): the sim is built through the headless harness, the RNG
 * is seeded, and no clock or unseeded randomness is read.
 */

import { describe, expect, it } from "vitest";
import { createDamageInstance } from "@/sim/combat";
import { stateHash, type Progression } from "@/sim/hash";
import { healthStoreFor } from "@/sim/systems/health-system";
import type { EntityHandle } from "@/core/ecs";
import { makeSim, type SimHarness } from "../harness/make-sim";
import { createFixtureSpec } from "../harness/content-fixture";

const PROGRESSION: Progression = { level: 1, xp: 0 };

/** A headless sim at RUN_ACTIVE, seeded so combat draws are reproducible. */
function simForCombat(): SimHarness {
  return makeSim({
    content: createFixtureSpec(),
    runSeed: 4242,
    mode: "classic",
    creatureId: "creature.default",
    difficulty: "Normal",
  });
}

/** Build the sim, allocate one target, and give it a full-health record. */
function simWithTarget(health: number): { harness: SimHarness; target: EntityHandle } {
  const harness = simForCombat();
  const target = harness.sim.world.handles.alloc();
  const record = healthStoreFor(harness.sim.world).recordFor(target);
  record.health = health;
  record.maxHealth = health;
  return { harness, target };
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

describe("determinism gate — a combat state change through stepSimulation moves the R-16.5 hash (task 28, D3)", () => {
  it("a damaged world and an undamaged world at the same tick hash differently", () => {
    // Same seed, same input, one tick. The treated entity takes 40 damage
    // through the public step; the control entity does not. If the fold skipped
    // component stores the two hashes would coincide.
    const damaged = simWithTarget(100);
    const control = simWithTarget(100);

    damaged.harness.sim.world.queues.damage.enqueue(plainInstance(damaged.target, 40));
    damaged.harness.step(1);
    control.harness.step(1);

    expect(damaged.harness.sim.world.tick).toBe(control.harness.sim.world.tick);
    expect(healthStoreFor(damaged.harness.sim.world).peek(damaged.target)!.health).toBeCloseTo(
      60,
      12,
    );
    expect(healthStoreFor(control.harness.sim.world).peek(control.target)!.health).toBeCloseTo(
      100,
      12,
    );
    expect(stateHash(damaged.harness.sim.world, PROGRESSION)).not.toBe(
      stateHash(control.harness.sim.world, PROGRESSION),
    );
  });

  it("the world's Health store is the one the systems and the fold share", () => {
    // The split-brain defect: `TargetingSystem` read `byName.get("Health")` while
    // `DamageSystem` read its own `WeakMap`. With one store set they are the same
    // object, and the record the system writes is the record the fold reads.
    const { harness, target } = simWithTarget(100);
    const viaWorld = harness.sim.world.stores.byName.get("Health");
    expect(viaWorld).toBe(healthStoreFor(harness.sim.world));
    expect(viaWorld).toBeDefined();
    expect((viaWorld as { get(i: number): unknown }).get(target)).toMatchObject({
      health: 100,
      maxHealth: 100,
      regen: 0,
    });
  });

  it("removing Health from byName changes the hash — the fold reads the store set", () => {
    // Non-vacuity: the fold must actually look the store up in `byName`. Delete
    // the one store and the digest changes, so a store the world owns cannot be
    // silently unfolded (`02` §7.4's "no silent omissions").
    const { harness } = simWithTarget(100);
    const before = stateHash(harness.sim.world, PROGRESSION);

    (harness.sim.world.stores.byName as Map<string, unknown>).delete("Health");

    const after = stateHash(harness.sim.world, PROGRESSION);
    expect(after).not.toBe(before);
  });

  it("a differing dyingUntilTick hashes differently — Health hashes all fields (finding 91-2)", () => {
    // Two worlds identical except the death clock. `isDying`/`deathWindowElapsed`
    // read `dyingUntilTick` every tick, so a divergence here changes a future
    // tick — exactly what R-16.5 must catch (`02` line 412). Before the fix the
    // fold read only the five scalars and the two hashes coincided.
    const a = simWithTarget(100);
    const b = simWithTarget(100);
    healthStoreFor(a.harness.sim.world).recordFor(a.target).dyingUntilTick = 50;
    expect(healthStoreFor(b.harness.sim.world).recordFor(b.target).dyingUntilTick).toBe(-1);
    expect(stateHash(a.harness.sim.world, PROGRESSION)).not.toBe(
      stateHash(b.harness.sim.world, PROGRESSION),
    );
  });

  it("a differing invulnerableUntilTick hashes differently — Health hashes all fields (finding 91-2)", () => {
    const a = simWithTarget(100);
    const b = simWithTarget(100);
    healthStoreFor(a.harness.sim.world).recordFor(a.target).invulnerableUntilTick = 30;
    expect(healthStoreFor(b.harness.sim.world).recordFor(b.target).invulnerableUntilTick).toBe(-1);
    expect(stateHash(a.harness.sim.world, PROGRESSION)).not.toBe(
      stateHash(b.harness.sim.world, PROGRESSION),
    );
  });

  it("records which M2 stores the fold hashes, so an unfolded store is a checked gap", () => {
    // The `R-16.5` fold reads a store only if it exposes `{ slots(), get() }`
    // (`asHashableStore`). `Health` does (task 28). `Projectile` and
    // `StatusEffects` are registered in `byName` for the systems but their row
    // shapes (`pos`/`vel` Vec3, `instances` an object array) and the pool's lack
    // of an index read are an open item — named here rather than left as a silent
    // omission (`02` §7.4). This test fails if the set changes in either
    // direction, so the gap cannot widen unnoticed.
    const { harness } = simWithTarget(100);
    const hashed = [...(harness.sim.world.stores.byName as Map<string, unknown>)]
      .filter(([, store]) => {
        const s = store as { slots?: unknown; get?: unknown };
        return typeof s.slots === "function" && typeof s.get === "function";
      })
      .map(([name]) => name);
    expect(hashed).toEqual(["Health"]);
  });
});
