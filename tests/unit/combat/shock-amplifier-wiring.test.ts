/**
 * `R-8.7` — the incoming-damage multiplier reaches every defender. `DamageSystem`
 * reads the defender's live Shock and Vulnerability stacks into the instance so
 * the pipeline's `5b` evaluates `M` for an ordinary enemy, not only for a boss
 * (`R-12.10` halves the bonus for a boss; it does not grant it).
 *
 * Also `R-18.6`'s queue contract at the unit level: an instance enqueued while
 * `DamageQueue.drain` runs is carried to the next drain, in arrival order.
 */
import { describe, expect, it } from "vitest";
import type { EntityHandle } from "@/core/ids";
import { DamageQueue, createDamageInstance, incomingMultiplier } from "@/sim/combat";
import { healthStoreFor } from "@/sim/systems/health-system";
import { REGISTRY } from "@/sim/systems/registry";
import { statusStoreFor } from "@/sim/systems/status-effect-system";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";

const BASE = 40;

function world() {
  const { sim } = makeSim({
    content: createFixtureSpec(),
    runSeed: 1,
    mode: "classic",
    creatureId: "creature.default",
    difficulty: "Normal",
  });
  const defender = sim.world.handles.alloc();
  const record = healthStoreFor(sim.world).recordFor(defender);
  record.maxHealth = 1000;
  record.health = 1000;
  return { sim, defender, record };
}

function applyStacks(
  sim: ReturnType<typeof world>["sim"],
  target: EntityHandle,
  kind: "Shock" | "Vulnerability",
  count: number,
): void {
  const container = statusStoreFor(sim.world).containerFor(target);
  for (let i = 0; i < count; i += 1) {
    container.applyStatus(kind, {
      sourceHandle: null,
      sourceDamage: 0,
      nowTick: sim.world.tick,
      element: "Lightning",
    });
  }
}

function hitFor(target: EntityHandle) {
  const inst = createDamageInstance();
  inst.targetHandle = target;
  inst.baseDamage = BASE;
  inst.pctPool = 1;
  inst.ignoresAttackerPools = true;
  inst.critEligible = false;
  return inst;
}

describe("R-8.7 incoming multiplier on non-boss defenders", () => {
  it.each([
    [2, 0],
    [0, 3],
    [3, 2],
  ])("R-8.7: %i Shock and %i Vulnerability stacks amplify a non-boss hit", (shock, vuln) => {
    const { sim, defender, record } = world();
    applyStacks(sim, defender, "Shock", shock);
    applyStacks(sim, defender, "Vulnerability", vuln);
    const inst = hitFor(defender);
    sim.world.queues.damage.enqueue(inst);

    REGISTRY.run(sim, sim.world.input, "RUN_ACTIVE");

    const expected = BASE * incomingMultiplier(shock, vuln);
    expect(expected).toBeGreaterThan(BASE);
    expect(inst.finalDamage).toBeCloseTo(expected, 12);
    expect(record.health).toBeCloseTo(1000 - expected, 12);
  });

  it("R-8.7: a non-boss defender with no stacks takes the unamplified hit", () => {
    const { sim, defender, record } = world();
    const inst = hitFor(defender);
    sim.world.queues.damage.enqueue(inst);

    REGISTRY.run(sim, sim.world.input, "RUN_ACTIVE");

    expect(inst.finalDamage).toBeCloseTo(BASE, 12);
    expect(record.health).toBeCloseTo(1000 - BASE, 12);
  });
});

describe("R-18.6 DamageQueue carries mid-drain enqueues", () => {
  it("R-18.6: instances enqueued during a drain resolve on the next drain, in arrival order", () => {
    const queue = new DamageQueue();
    const first = createDamageInstance();
    first.seq = 1;
    const second = createDamageInstance();
    second.seq = 2;
    const carriedA = createDamageInstance();
    carriedA.seq = 10;
    const carriedB = createDamageInstance();
    carriedB.seq = 11;
    queue.enqueue(first);
    queue.enqueue(second);

    const pass1: number[] = [];
    queue.drain((inst) => {
      pass1.push(inst.seq);
      if (inst.seq === 1) queue.enqueue(carriedA);
      if (inst.seq === 2) queue.enqueue(carriedB);
    });
    expect(pass1).toEqual([1, 2]);
    expect(queue.length).toBe(2);

    const pass2: number[] = [];
    queue.drain((inst) => pass2.push(inst.seq));
    expect(pass2).toEqual([10, 11]);
    expect(queue.length).toBe(0);
  });
});
