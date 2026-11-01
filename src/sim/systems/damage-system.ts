/**
 * `sim/systems/damage-system` — the registered `DamageSystem` (`02` §5.3 row 10;
 * `10-modules.md` §3.2's `sim/systems/damage-system` row; task 21).
 *
 * One `SystemDef` that drains the world's damage queue through `R-6.1`'s
 * pipeline steps `0`–`9` with `R-6.13`'s sub-stages, in the rulebook's fixed
 * order. Systems are data-registered, not hardcoded in a loop (charter §2.4):
 * this file is the system; `sim/systems/registry.ts` holds the one-line
 * `REGISTRY_DEFS` entry (`02` §5.6).
 *
 * **Order.** `02` §5.3 numbers `DamageSystem` 10, after `CollisionSystem` (9)
 * and before `StatusEffectSystem` (11); with `ORDER_GAP = 100` the key is
 * `1000`.
 *
 * **Phase.** `02` §5.4 gives `DamageSystem` `RUN_ACTIVE` only.
 *
 * **Determinism** (`AGENTS.md` §4). The system allocates nothing on the hot
 * path: `drain` walks the queue's existing array, and the pipeline mutates each
 * instance in place. The crit roll is the only RNG draw and comes from
 * `STREAM_COMBAT` (`R-6.3`). Queue drain order is arrival order, never key
 * order.
 */

import type { Sim } from "../bootstrap";
import {
  TriggerBus,
  absorbShield,
  enterDying,
  isInvulnerable,
  runPipeline,
  runTriggerOrder,
  shouldEnterDying,
} from "../combat";
import type { DamageInstance, TriggerOrderContext } from "../combat";
import { applyAbilityStatuses } from "../abilities/status-application";
import { ABILITY_DEFS, abilityDefsById, type AbilityDef } from "@/content/abilities";
import { healthStoreFor } from "./health-system";
import { applyStatusToEntity } from "./status-effect-system";
import { phaseMask, type SystemDef } from "./system-def";

/**
 * Apply one resolved instance's shield absorption and health loss to `record`
 * (`R-6.1` step 6–7, `R-7.3`). Step 6 absorbs up to the shield and step 7
 * subtracts the remainder from health, floored at `0`; the shield overflow is
 * discarded, never carried (`R-7.3`).
 */
function applyDamageInstance(
  record: import("../combat").HealthRecord,
  instance: DamageInstance,
): void {
  if (instance.friendlyFire) return;
  const absorbed = absorbShield(record, instance.finalDamage, instance.bypassShield);
  instance.absorbed = absorbed;
  instance.healthDamage = instance.finalDamage - absorbed;
  instance.overkill = Math.max(0, instance.healthDamage - record.health);
  const next = record.health - instance.healthDamage;
  record.health = next < 0 ? 0 : next;
}

/**
 * Per-world trigger registrations. Like `healthStoreFor`, one bus per world so
 * every system and every later registration reaches the **same** dispatch table
 * (`02` §5.5's deferred-trigger rule). A `WeakMap` is used because the bus holds
 * function handlers, not hashed component state — it is not part of the `R-16.5`
 * fold and carries no key-order result (`AGENTS.md` §4).
 */
const triggerBuses = new WeakMap<object, TriggerBus>();

/** The trigger bus for `world`, creating it on first use. */
export function triggerBusFor(world: object): TriggerBus {
  let bus = triggerBuses.get(world);
  if (bus === undefined) {
    bus = new TriggerBus();
    triggerBuses.set(world, bus);
  }
  return bus;
}

/**
 * The loaded ability catalogue, keyed by id (`R-10.14`'s lookup). Built once;
 * the content is frozen at load, so this is a stable read-only table. The
 * content-registry seam (`R-16.8`) is injected into `SimDeps` but is not carried
 * on the `Sim` the systems see, so the catalogue is the loaded set reachable
 * here — the same records `createAbilityStore` would serve.
 */
const ABILITY_BY_ID: ReadonlyMap<string, AbilityDef> = abilityDefsById(ABILITY_DEFS);

/**
 * The `R-5.14` step-3 context for `sim`: the ability lookup and the status sink.
 * The sink resolves the defender's eligibility flags and writes through
 * `applyStatusToEntity`, the one place the R-8 gate and the `StatusApplied`
 * emit live.
 */
function statusApplicationContext(sim: Sim) {
  return {
    lookup: (defId: string): AbilityDef | undefined => ABILITY_BY_ID.get(defId),
    rng: sim.world.rng.STREAM_COMBAT,
    nowTick: sim.world.tick,
    applyStatus: (
      target: DamageInstance["targetHandle"],
      kind: Parameters<typeof applyStatusToEntity>[2],
      source: Parameters<typeof applyStatusToEntity>[3],
    ) => {
      const record = healthStoreFor(sim.world).peek(target);
      const invulnerable = record !== undefined && isInvulnerable(record, sim.world.tick);
      applyStatusToEntity(sim, target, kind, source, {
        alive: true,
        invulnerable,
        cappedToZero: false,
      });
    },
  };
}

/**
 * The `DamageSystem` descriptor (`02` §5.1/§5.3). Its `run` drains
 * `world.queues.damage` through the pipeline and applies the result to the
 * target's health record (`R-7.3`), then runs `R-5.14`'s on-hit/on-kill trigger
 * ordering (`runTriggerOrder`) for that instance: `DamageDealt` (step 1) now
 * publishes from the ordering, so the pipeline is invoked without its own sink
 * and `DamageDealt` is emitted exactly once, in the rule's position. An
 * invulnerable target is discarded **before step 1** with no events (`R-7.5`).
 *
 * **`R-5.14`'s death group and its seams.** When this instance first brings the
 * defender to `0` HP (`shouldEnterDying`), step 4 runs: `EntityDied` publishes
 * and the `DYING` clock arms here, so `HealthSystem` (order 1050, later this
 * tick) sees the latched clock and does not double-fire (`R-7.6`). The status
 * application (step 3) and the reward drops (step 4, `R-9.3`) are **seams**: the
 * ordering calls them in position, but which statuses an instance applies and
 * what a death-drop table holds are content `sim/abilities` (M3) owns, so the
 * hooks are no-ops until that content lands. The order is complete; only the
 * content behind two of its steps is deferred.
 */
export const DamageSystem: SystemDef = {
  id: "DamageSystem",
  order: 1000,
  phaseMask: phaseMask("RUN_ACTIVE"), // 02 §5.4: RUN_ACTIVE only
  needsRender: false,
  run(sim: Sim): void {
    const { world } = sim;
    const store = healthStoreFor(world);
    const bus = triggerBusFor(world);
    const nowTick = world.tick;
    world.queues.damage.drain((instance) => {
      const record = store.peek(instance.targetHandle);
      // R-7.5: an invulnerable entity's instance is discarded before step 1 and
      // no events fire — so the pipeline never runs and no DamageDealt emits.
      if (record !== undefined && isInvulnerable(record, nowTick)) {
        instance.applied = true;
        instance.finalDamage = 0;
        return;
      }
      if (record !== undefined) {
        // Feed the pipeline the defender's live shield and health-before (R-7.3,
        // R-6.9) so its output matches the state this apply writes back.
        instance.shield = record.shield;
        instance.healthBefore = record.health;
      }
      // No event sink here: R-5.14 step 1 owns the DamageDealt publication, so
      // the pipeline only computes the output and the ordering emits it once.
      runPipeline(instance, world.rng.STREAM_COMBAT);
      if (record !== undefined) applyDamageInstance(record, instance);

      const defenderReachedZero = record !== undefined && shouldEnterDying(record, nowTick);
      const ctx: TriggerOrderContext = {
        bus,
        attackerHandle: instance.sourceHandle,
        defenderHandle: instance.targetHandle,
        defenderReachedZero,
        emitDamageDealt: (inst) => emitDamageDealt(sim, inst),
        // Step 3 (R-5.14, R-8) is now POPULATED: an ability's status
        // applications are resolved from its content record and applied here,
        // in the rule's position. M3 T42 wires the cross-milestone seam M2 left
        // open (`sim/abilities/status-application`).
        applyStatuses: (inst) => applyAbilityStatuses(inst, statusApplicationContext(sim)),
        emitEntityDied: (inst) => {
          if (record !== undefined) enterDying(record, nowTick);
          emitEntityDied(sim, inst);
        },
        // Seam (M3/M4 content, R-9.3): the drop table is content-owned.
        grantDrops: () => {},
      };
      if (!instance.friendlyFire) runTriggerOrder(instance, ctx);
    });
  },
};

/**
 * `R-6.12` — publish `DamageDealt` for a resolved instance. The guard is the
 * pipeline's own (`sourceHandle` and `abilityId` present), preserved here so the
 * event still fires for exactly the instances it did before the ordering moved
 * the publication.
 */
function emitDamageDealt(sim: Sim, instance: DamageInstance): void {
  if (instance.sourceHandle === null || instance.abilityId === null) return;
  sim.events.emit({
    kind: "DamageDealt",
    tick: instance.tick,
    sourceHandle: instance.sourceHandle,
    targetHandle: instance.targetHandle,
    amount: instance.finalDamage,
    overkill: instance.overkill,
    element: instance.element,
    wasCrit: instance.wasCrit,
    abilityId: instance.abilityId,
  });
}

/**
 * `R-7.6`/`R-5.14` — publish `EntityDied` when this instance reaches 0 HP. The
 * killer is the payload's `sourceHandle`; for a hazard (`sourceHandle = null`)
 * the victim reports itself, matching the health path's neutral fallback.
 */
function emitEntityDied(sim: Sim, instance: DamageInstance): void {
  sim.events.emit({
    kind: "EntityDied",
    tick: sim.world.tick,
    handle: instance.targetHandle,
    sourceHandle: instance.sourceHandle ?? instance.targetHandle,
  });
}
