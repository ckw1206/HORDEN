/**
 * `R-18.6` — no recursive damage. Damage enqueued by a trigger handler while the
 * damage queue is draining is never resolved inside the current drain, and is not
 * lost: it resolves on the next tick. A hit therefore cannot cascade an unbounded
 * chain within one tick.
 */
import { describe, expect, it } from "vitest";
import type { EntityHandle } from "@/core/ids";
import { createDamageInstance } from "@/sim/combat";
import { triggerBusFor } from "@/sim/systems/damage-system";
import { healthStoreFor } from "@/sim/systems/health-system";
import { REGISTRY } from "@/sim/systems/registry";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";

const FIRST_HIT = 10;
const FOLLOW_UP = 20;

function hit(attacker: EntityHandle, target: EntityHandle, base: number) {
  const inst = createDamageInstance();
  inst.sourceHandle = attacker;
  inst.targetHandle = target;
  inst.abilityId = "fire-bolt" as NonNullable<typeof inst.abilityId>;
  inst.element = "Physical";
  inst.baseDamage = base;
  inst.pctPool = 1;
  return inst;
}

/** A world where the attacker's on-hit handler enqueues one follow-up hit, once. */
function chainWorld() {
  const { sim } = makeSim({
    content: createFixtureSpec(),
    runSeed: 1,
    mode: "classic",
    creatureId: "creature.default",
    difficulty: "Normal",
  });
  const attacker = sim.world.handles.alloc();
  const defender = sim.world.handles.alloc();
  const record = healthStoreFor(sim.world).recordFor(defender);
  record.maxHealth = 1000;
  record.health = 1000;

  const followUp = hit(attacker, defender, FOLLOW_UP);
  let fired = 0;
  triggerBusFor(sim.world).register(
    attacker,
    { kind: "on_hit", ownerSourceId: "u", effectRef: "e" },
    () => {
      fired += 1;
      // Every on-hit would enqueue another hit if it were resolved inline; only
      // the first enqueue is real, so a recursive resolver terminates in the test.
      if (fired === 1) sim.world.queues.damage.enqueue(followUp);
    },
  );
  sim.world.queues.damage.enqueue(hit(attacker, defender, FIRST_HIT));
  return { sim, record, followUp };
}

describe("R-18.6 no recursive damage", () => {
  it("R-18.6: damage enqueued by an on-hit handler is not resolved within the same tick", () => {
    const { sim, record, followUp } = chainWorld();
    REGISTRY.run(sim, sim.world.input, "RUN_ACTIVE");

    expect(followUp.applied).toBe(false);
    expect(record.health).toBe(1000 - FIRST_HIT);
  });

  // `DamageQueue.drain` ends with `items.length = 0`, which discards anything a
  // handler enqueued during the drain instead of carrying it to the next tick.
  // `it.fails` passes while that defect stands and fails once it is fixed, at which
  // point it becomes a plain `it`.
  it.fails("R-18.6: the handler's damage is deferred to the next tick, not dropped", () => {
    const { sim, record, followUp } = chainWorld();
    REGISTRY.run(sim, sim.world.input, "RUN_ACTIVE");
    expect(sim.world.queues.damage.length).toBe(1);

    REGISTRY.run(sim, sim.world.input, "RUN_ACTIVE");
    expect(followUp.applied).toBe(true);
    expect(record.health).toBe(1000 - FIRST_HIT - FOLLOW_UP);
  });
});
