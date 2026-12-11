import { describe, expect, it } from "vitest";
import { createDamageInstance } from "@/sim/combat";
import { healthStoreFor } from "@/sim/systems/health-system";
import { applyAbilityStatuses } from "@/sim/abilities";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";

/**
 * `R-5.14` step 3 — the cross-milestone wiring M3 owes M2: an ability that
 * applies a status must reach the damage pipeline **in production**, not only
 * under a unit test of the ordering. The production path is the registered
 * `DamageSystem` draining the damage queue and running `runTriggerOrder`, whose
 * step-3 hook is now populated by `sim/abilities/status-application`.
 *
 * Every test here drives the public `stepSimulation` (via the harness `step`),
 * so it is red if the wiring is absent: the seam it exercises is the real one.
 */

/** A headless sim at RUN_ACTIVE. */
function simForFix(): SimHarness {
  return makeSim({
    content: createFixtureSpec(),
    runSeed: 4242,
    mode: "classic",
    creatureId: "creature.default",
    difficulty: "Normal",
  });
}

/**
 * Queue a plain damage instance whose `abilityId` names a real catalogue ability,
 * targeting `targetHandle`. This is exactly what a firing ability's damage packet
 * looks like to the pipeline (`R-6.1`).
 */
function abilityDamage(targetHandle: number, abilityId: string, baseDamage: number) {
  const instance = createDamageInstance();
  instance.sourceHandle = 1 as typeof instance.targetHandle;
  instance.targetHandle = targetHandle as typeof instance.targetHandle;
  instance.abilityId = abilityId as NonNullable<typeof instance.abilityId>;
  instance.element = "Fire";
  instance.baseDamage = baseDamage;
  instance.pctPool = 1;
  instance.critEligible = false;
  instance.tick = 0;
  return instance;
}

describe("D-651 a lingering tick rolls no statuses", () => {
  it("skipStatuses deals the damage but applies none, where the same hit would (chance 1.0)", () => {
    const harness = simForFix();
    const target = harness.sim.world.handles.alloc();
    healthStoreFor(harness.sim.world).recordFor(target).health = 500;
    const skipped = abilityDamage(target, "pyre_cataclysm", 30);
    skipped.skipStatuses = true;
    harness.sim.world.queues.damage.enqueue(skipped);
    harness.step(1);
    const events = harness.drainEvents();
    expect(events.filter((e) => e.kind === "DamageDealt")).toHaveLength(1);
    expect(events.filter((e) => e.kind === "StatusApplied")).toHaveLength(0);
  });
});

describe("R-5.14 step 3 — ability status application in production", () => {
  it("R-5.14: an ability's status application reaches the pipeline through the registered DamageSystem", () => {
    const harness = simForFix();
    const target = harness.sim.world.handles.alloc();
    // A health record exists for the damage to land on; the same store
    // DamageSystem reads.
    healthStoreFor(harness.sim.world).recordFor(target).health = 500;

    // pyre_cataclysm applies Burn at chance 1.0 (no roll), so it always applies.
    harness.sim.world.queues.damage.enqueue(abilityDamage(target, "pyre_cataclysm", 30));
    expect(harness.sim.world.queues.damage.length).toBe(1);

    // The ONLY call: the public step entry point — production, not a seam call.
    harness.step(1);

    const events = harness.drainEvents();
    const applied = events.filter((e) => e.kind === "StatusApplied");
    expect(applied).toHaveLength(1);
    expect((applied[0] as unknown as { statusKind: string; targetHandle: number }).statusKind).toBe(
      "Burn",
    );
    expect((applied[0] as unknown as { targetHandle: number }).targetHandle).toBe(target);
  });

  it("R-5.14: an ability with no status applications applies none (the negative case)", () => {
    const harness = simForFix();
    const target = harness.sim.world.handles.alloc();
    healthStoreFor(harness.sim.world).recordFor(target).health = 500;

    // bramble_sweep declares statusApplications: [] — nothing must apply.
    harness.sim.world.queues.damage.enqueue(abilityDamage(target, "bramble_sweep", 10));

    harness.step(1);

    const applied = harness.drainEvents().filter((e) => e.kind === "StatusApplied");
    expect(applied).toHaveLength(0);
  });

  it("R-5.14: a hazard instance (abilityId null) applies no status", () => {
    const harness = simForFix();
    const target = harness.sim.world.handles.alloc();
    healthStoreFor(harness.sim.world).recordFor(target).health = 500;

    const instance = abilityDamage(target, "pyre_cataclysm", 30);
    instance.abilityId = null; // a hazard / environmental hit
    harness.sim.world.queues.damage.enqueue(instance);

    harness.step(1);

    expect(harness.drainEvents().filter((e) => e.kind === "StatusApplied")).toHaveLength(0);
  });
});

describe("sim/abilities status application — the roll rule (R-8)", () => {
  it("R-8: a chance of 1.0 applies with no draw; the count is observable", () => {
    // A pure call: no sim needed, the sink is a spy. `pyre_cataclysm` applies
    // exactly one status.
    const calls: string[] = [];
    let draws = 0;
    const ctx = {
      lookup: (id: string) =>
        id === "pyre_cataclysm"
          ? ({ statusApplications: [{ kind: "Burn", chance: 1.0 }] } as never)
          : undefined,
      rng: {
        nextU32: () => 0,
        nextFloat: () => {
          draws += 1;
          return 0.5;
        },
      },
      nowTick: 0,
      applyStatus: (_t: number, kind: string) => {
        calls.push(kind);
      },
    };

    const instance = abilityDamage(2, "pyre_cataclysm", 10);
    const count = applyAbilityStatuses(instance, ctx as never);

    expect(count).toBe(1);
    expect(calls).toEqual(["Burn"]);
    // chance 1.0 takes no draw from STREAM_COMBAT.
    expect(draws).toBe(0);
  });

  it("R-8: a chance below the roll does not apply (the stream decides)", () => {
    const calls: string[] = [];
    const ctx = {
      lookup: () => ({ statusApplications: [{ kind: "Slow", chance: 0.4 }] }) as never,
      rng: { nextU32: () => 0, nextFloat: () => 0.9 }, // 0.9 >= 0.4 → miss
      nowTick: 0,
      applyStatus: (_t: number, kind: string) => {
        calls.push(kind);
      },
    };

    const instance = abilityDamage(2, "tide_lance", 10);

    expect(applyAbilityStatuses(instance, ctx as never)).toBe(0);
    expect(calls).toEqual([]);
  });
});
