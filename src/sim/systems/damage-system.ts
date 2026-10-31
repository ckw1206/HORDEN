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
import { absorbShield, isInvulnerable, runPipeline } from "../combat";
import type { DamageInstance } from "../combat";
import { healthStoreFor } from "./health-system";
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
 * The `DamageSystem` descriptor (`02` §5.1/§5.3). Its `run` drains
 * `world.queues.damage` through the pipeline, publishing `DamageDealt` for each
 * resolved instance (`R-6.12`), and applies the result to the target's health
 * record (`R-7.3`). An invulnerable target is discarded **before step 1** with no
 * events (`R-7.5`).
 */
export const DamageSystem: SystemDef = {
  id: "DamageSystem",
  order: 1000,
  phaseMask: phaseMask("RUN_ACTIVE"), // 02 §5.4: RUN_ACTIVE only
  needsRender: false,
  run(sim: Sim): void {
    const { world } = sim;
    const store = healthStoreFor(world);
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
      runPipeline(instance, world.rng.STREAM_COMBAT, sim.events);
      if (record !== undefined) applyDamageInstance(record, instance);
    });
  },
};
