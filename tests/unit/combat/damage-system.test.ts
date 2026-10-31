/**
 * `DamageSystem` registration + drain tests (task 21). Every test name contains
 * the `R-*` it asserts where it asserts a rule; registration tests cite `02` §5.3
 * as their source.
 */
import { describe, expect, it } from "vitest";
import { REGISTRY } from "@/sim/systems/registry";
import { DamageQueue, createDamageInstance, runPipeline } from "@/sim/combat";
import { healthStoreFor } from "@/sim/systems/health-system";
import { triggerBusFor } from "@/sim/systems/damage-system";
import { makeSim } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";
import type { EntityHandle } from "@/core/ids";

function simForDamage() {
  return makeSim({
    content: createFixtureSpec(),
    runSeed: 1,
    mode: "classic",
    creatureId: "creature.default",
    difficulty: "Normal",
  });
}

describe("DamageSystem registration (02 §5.3)", () => {
  it("02 §5.3: DamageSystem is registered with order 1000 and a non-empty RUN_ACTIVE phaseMask", () => {
    const def = REGISTRY.defs.find((d) => d.id === "DamageSystem");
    expect(def).toBeDefined();
    expect(def!.order).toBe(1000);
    expect(def!.phaseMask).not.toBe(0);
    // The registry validates that no two systems share an order.
    const orders = REGISTRY.defs.map((d) => d.order);
    expect(new Set(orders).size).toBe(orders.length);
  });

  it("R-6.1: DamageSystem drains the world's damage queue through the pipeline, emitting DamageDealt", () => {
    const { sim } = simForDamage();
    const instance = createDamageInstance();
    instance.sourceHandle = 1 as typeof instance.targetHandle;
    instance.targetHandle = 2 as typeof instance.targetHandle;
    instance.abilityId = "fire-bolt" as NonNullable<typeof instance.abilityId>;
    instance.element = "Fire";
    instance.ignoresAttackerPools = false;
    instance.baseDamage = 100;
    instance.pctPool = 1;
    instance.tick = 3;

    sim.world.queues.damage.enqueue(instance);
    expect(sim.world.queues.damage.length).toBe(1);

    REGISTRY.run(sim, sim.world.input, "RUN_ACTIVE");

    expect(sim.world.queues.damage.length).toBe(0);
    expect(instance.applied).toBe(true);
    expect(instance.finalDamage).toBeCloseTo(100.0, 12);
  });

  it("R-14.3: DamageSystem does not run outside RUN_ACTIVE (its phaseMask gates it)", () => {
    const { sim } = simForDamage();
    const instance = createDamageInstance();
    instance.baseDamage = 50;
    instance.ignoresAttackerPools = true;
    sim.world.queues.damage.enqueue(instance);

    REGISTRY.run(sim, sim.world.input, "PAUSED");

    // Not drained: the system is gated to RUN_ACTIVE (02 §5.4).
    expect(sim.world.queues.damage.length).toBe(1);
    expect(instance.applied).toBe(false);
  });

  it("R-6.13: the queue drains in arrival order (FIFO), not key order", () => {
    const queue = new DamageQueue();
    const seen: number[] = [];
    const a = createDamageInstance();
    a.seq = 1;
    const b = createDamageInstance();
    b.seq = 2;
    const c = createDamageInstance();
    c.seq = 3;
    queue.enqueue(a);
    queue.enqueue(b);
    queue.enqueue(c);
    queue.drain((inst) => seen.push(inst.seq));
    expect(seen).toEqual([1, 2, 3]);
    expect(queue.length).toBe(0);
  });

  it("R-6.10: the system is a pure drain — two identical queue runs produce identical results", () => {
    const runOne = () => {
      const { sim } = simForDamage();
      const inst = createDamageInstance();
      inst.ignoresAttackerPools = false;
      inst.baseDamage = 25;
      inst.flatAdds = 5;
      inst.pctPool = 1.3 * 1.2 * 1.15;
      inst.critEligible = true;
      inst.critChance = 0.5;
      inst.critMultiplier = 2;
      inst.defenderDR = 0.2;
      inst.defenderResistance = -0.25;
      inst.shockStacks = 1;
      inst.vulnStacks = 2;
      sim.world.queues.damage.enqueue(inst);
      REGISTRY.run(sim, sim.world.input, "RUN_ACTIVE");
      return inst.finalDamage;
    };
    expect(runOne()).toBe(runOne());
  });

  it("R-6.12: the queued instance's DamageDealt is emitted via the sim's event sink", () => {
    const harness = simForDamage();
    const inst = createDamageInstance();
    inst.sourceHandle = 1 as typeof inst.targetHandle;
    inst.targetHandle = 2 as typeof inst.targetHandle;
    inst.abilityId = "fire-bolt" as NonNullable<typeof inst.abilityId>;
    inst.element = "Fire";
    inst.baseDamage = 10;
    inst.pctPool = 1;
    harness.sim.world.queues.damage.enqueue(inst);

    REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");
    const events = harness.drainEvents();
    expect(events.some((e) => e.kind === "DamageDealt")).toBe(true);
  });

  it("R-6.1: runPipeline is reachable directly from the combat barrel", () => {
    const inst = createDamageInstance();
    inst.baseDamage = 5;
    inst.ignoresAttackerPools = true;
    runPipeline(inst, simForDamage().sim.world.rng.STREAM_COMBAT);
    expect(inst.finalDamage).toBeCloseTo(5, 12);
  });
});

describe("R-5.14 trigger ordering wired into DamageSystem", () => {
  it("R-5.14: a lethal drain emits DamageDealt before EntityDied and fires the attacker's on-kill", () => {
    const harness = simForDamage();
    const { sim, drainEvents } = harness;
    const attacker = sim.world.handles.alloc();
    const defender = sim.world.handles.alloc();
    const store = healthStoreFor(sim.world);
    const record = store.recordFor(defender);
    record.maxHealth = 10;
    record.health = 10;

    const seq: string[] = [];
    const bus = triggerBusFor(sim.world);
    bus.register(attacker, { kind: "on_kill", ownerSourceId: "u", effectRef: "e" }, () =>
      seq.push("on_kill"),
    );

    const inst = createDamageInstance();
    inst.sourceHandle = attacker;
    inst.targetHandle = defender;
    inst.abilityId = "fire-bolt" as NonNullable<typeof inst.abilityId>;
    inst.element = "Physical";
    inst.baseDamage = 999;
    inst.pctPool = 1;
    sim.world.queues.damage.enqueue(inst);

    REGISTRY.run(sim, sim.world.input, "RUN_ACTIVE");

    // The ordering: DamageDealt (step 1) precedes EntityDied (step 4), and the
    // attacker's on-kill (step 4) fired after the death event.
    const events = drainEvents();
    const dealtAt = events.findIndex((e) => e.kind === "DamageDealt");
    const diedAt = events.findIndex((e) => e.kind === "EntityDied");
    expect(dealtAt).toBeGreaterThanOrEqual(0);
    expect(diedAt).toBeGreaterThan(dealtAt);
    expect(seq).toEqual(["on_kill"]);
  });

  it("R-5.14: a kill is observed once — HealthSystem does not double-fire EntityDied after DamageSystem", () => {
    const harness = simForDamage();
    const { sim, drainEvents } = harness;
    const defender = sim.world.handles.alloc();
    const store = healthStoreFor(sim.world);
    const record = store.recordFor(defender);
    record.maxHealth = 10;
    record.health = 10;

    const inst = createDamageInstance();
    inst.sourceHandle = 1 as EntityHandle;
    inst.targetHandle = defender;
    inst.abilityId = "fire-bolt" as NonNullable<typeof inst.abilityId>;
    inst.baseDamage = 999;
    inst.pctPool = 1;
    sim.world.queues.damage.enqueue(inst);

    // DamageSystem (order 1000) observes the death and latches the DYING clock;
    // HealthSystem (order 1050) then sees the latched clock and fires nothing.
    REGISTRY.run(sim, sim.world.input, "RUN_ACTIVE");

    expect(drainEvents().filter((e) => e.kind === "EntityDied")).toHaveLength(1);
  });
});
