/**
 * `tests/determinism/combat-state-hash` — the decisive D3 check: does a **combat
 * state change made through the public `stepSimulation`** move the `R-16.5`
 * hash? (`02` §7.4's "a store that affects a future tick but is not
 * hashed lets two runs diverge while the replay test still passes".)
 *
 * **What this test guards.** Combat stores live in `world.stores.byName`, which
 * the fold reads via `HASH_STORE_ORDER`; if they were held elsewhere `stateHash`
 * would fold only the tick, run state and RNG, and two runs could diverge in any
 * combat store without the hash noticing. This test drives damage through the public step and
 * asserts the hash differs from **the same world undamaged at the same tick** —
 * red if the stores are not folded.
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
import { stateHash, STORE_STATUS, OWED_STORES } from "@/sim/hash";
import { healthStoreFor } from "@/sim/systems/health-system";
import type { EntityHandle } from "@/core/ecs";
import { makeSim, type SimHarness } from "../harness/make-sim";
import { createFixtureSpec } from "../harness/content-fixture";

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

describe("determinism gate — a combat state change through stepSimulation moves the R-16.5 hash", () => {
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
    expect(stateHash(damaged.harness.sim.world)).not.toBe(stateHash(control.harness.sim.world));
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

  it("removing Health from byName THROWS — a built store cannot be silently unfolded", () => {
    // Non-vacuity. A fold that silently skipped a missing store would make
    // deleting `Health` merely *change the digest*, which is not a feature.
    // `Health` is classified `"built"` in `STORE_STATUS`, so the fold refuses to
    // produce a hash that omits it:
    // a hash covering less than it claims is worse than no hash.
    const { harness } = simWithTarget(100);

    (harness.sim.world.stores.byName as Map<string, unknown>).delete("Health");

    expect(() => stateHash(harness.sim.world)).toThrowError(/store "Health"/);
    expect(() => stateHash(harness.sim.world)).toThrowError(/classified "built" in STORE_STATUS/);
  });

  it("a differing dyingUntilTick hashes differently — Health hashes all fields", () => {
    // Two worlds identical except the death clock. `isDying`/`deathWindowElapsed`
    // read `dyingUntilTick` every tick, so a divergence here changes a future
    // tick — exactly what R-16.5 must catch (`02` line 412). Before the fix the
    // fold read only the five scalars and the two hashes coincided.
    const a = simWithTarget(100);
    const b = simWithTarget(100);
    healthStoreFor(a.harness.sim.world).recordFor(a.target).dyingUntilTick = 50;
    expect(healthStoreFor(b.harness.sim.world).recordFor(b.target).dyingUntilTick).toBe(-1);
    expect(stateHash(a.harness.sim.world)).not.toBe(stateHash(b.harness.sim.world));
  });

  it("a differing invulnerableUntilTick hashes differently — Health hashes all fields", () => {
    const a = simWithTarget(100);
    const b = simWithTarget(100);
    healthStoreFor(a.harness.sim.world).recordFor(a.target).invulnerableUntilTick = 30;
    expect(healthStoreFor(b.harness.sim.world).recordFor(b.target).invulnerableUntilTick).toBe(-1);
    expect(stateHash(a.harness.sim.world)).not.toBe(stateHash(b.harness.sim.world));
  });

  it("the foldable store set is exactly the stores STORE_STATUS calls built", () => {
    // The `R-16.5` fold reads a store only if it exposes `{ slots(), get() }`
    // (`asHashableStore`). The comparison is against
    // `sim/hash/store-construction`'s register rather than a hardcoded list,
    // because a hardcoded list is a second declaration site that drifts and could
    // not tell a *newly built* store from a *silently skipped* one.
    //
    // The assertion is two-directional, so it fails if the set changes either way:
    // every store the register calls `"built"` must expose the fold surface, and
    // no store may expose it while the register calls it `"owed"` (which would
    // mean a store is being folded without the register — and the owed-store
    // reason — being updated).
    const { harness } = simWithTarget(100);
    const foldable = [...(harness.sim.world.stores.byName as Map<string, unknown>)]
      .filter(([, store]) => {
        const s = store as { slots?: unknown; get?: unknown };
        return typeof s.slots === "function" && typeof s.get === "function";
      })
      .map(([name]) => name)
      .sort();

    const declaredBuilt = Object.entries(STORE_STATUS)
      .filter(([, status]) => status === "built")
      .map(([name]) => name)
      .sort();

    expect(foldable).toEqual(declaredBuilt);

    // And every `"owed"` store carries a reason — the "named" half of `02`
    // §7.4.1's "named, checked gap". A gap with no reason is a silent skip
    // wearing a register's clothes.
    for (const [name, status] of Object.entries(STORE_STATUS)) {
      if (status === "owed") {
        expect(OWED_STORES[name], `owed store "${name}" has no recorded reason`).toBeTruthy();
      }
    }
  });
});
