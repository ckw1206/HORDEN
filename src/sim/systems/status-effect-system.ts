/**
 * `sim/systems/status-effect-system` — the registered `StatusEffectSystem`
 * (`02` §5.3 row 11, §5.4; `10-modules.md` §3.2's `sim/systems/status-effect-system`
 * row; task 24).
 *
 * One `SystemDef` that, once per fixed step, advances and expires every entity's
 * status container and ticks the periodic kinds (`R-8.1`, `R-8.2`, `R-8.5`,
 * `R-8.6`). Systems are data-registered, not hardcoded in a loop (charter §2.4):
 * this file is the system; `sim/systems/registry.ts` holds the one-line
 * `REGISTRY_DEFS` entry (`02` §5.6).
 *
 * **Order.** `02` §5.3 numbers `StatusEffectSystem` 11, after `DamageSystem` (10)
 * and before `ExperienceSystem` (12); with `ORDER_GAP = 100` the key is `1100`.
 *
 * **Phase.** `02` §5.4 gives `StatusEffectSystem` `RUN_ACTIVE` only.
 *
 * **Per-world state.** The containers are per-world, so the system caches one
 * `StatusStore` per `World` in a `WeakMap`. That is not an ambient module
 * singleton the sim reads (`02` §2.3): the store is created for a specific world
 * and reached only through it, so two sims in one process never share status
 * state. The store's traversal is ascending entity index (`R-16.4`).
 *
 * **Determinism (`AGENTS.md` §4).** The system allocates nothing per container
 * on the hot path; the container's tick and expiry walk their instance arrays in
 * place. Periodic ticks enqueue through the world's own damage queue, resolved
 * by `DamageSystem` on the following step, so no RNG is drawn here (`R-6.10`).
 */

import type { EntityHandle } from "@/core/ids";
import type { World } from "../bootstrap";
import { createDamageInstance, StatusStore } from "../combat";
import type { StatusWorldHooks } from "../combat";
import { phaseMask, type SystemDef } from "./system-def";

/** Per-world status stores, keyed by the world so no two sims share state. */
const STORES = new WeakMap<World, StatusStore>();

/** The store for `world`, created on first use. */
export function statusStoreFor(world: World): StatusStore {
  let store = STORES.get(world);
  if (store === undefined) {
    store = new StatusStore();
    STORES.set(world, store);
  }
  return store;
}

/**
 * Queue one status tick (or arc) as a damage instance against `target`
 * (`R-8.2`, `R-8.5`). A status tick skips attacker pools and crit
 * (`ignoresAttackerPools` / `critEligible` false) and bypasses shields only for
 * Poison (`R-7.3`), which the caller's `bypassShield` encodes.
 */
function queueStatusDamage(
  world: World,
  target: EntityHandle,
  amount: number,
  element: string,
  bypass: boolean,
): void {
  const instance = createDamageInstance();
  instance.sourceHandle = null;
  instance.targetHandle = target;
  instance.abilityId = null;
  instance.element = element as typeof instance.element;
  instance.tick = world.tick;
  instance.baseDamage = amount;
  instance.pctPool = 1;
  instance.ignoresAttackerPools = true;
  instance.critEligible = false;
  instance.bypassShield = bypass;
  world.queues.damage.enqueue(instance);
}

/**
 * The `StatusEffectSystem` descriptor (`02` §5.1/§5.3). Its `run` advances and
 * expires containers, then ticks due periodic instances.
 */
export const StatusEffectSystem: SystemDef = {
  id: "StatusEffectSystem",
  order: 1100,
  phaseMask: phaseMask("RUN_ACTIVE"), // 02 §5.4: RUN_ACTIVE only
  needsRender: false,
  run(sim): void {
    const { world } = sim;
    const store = statusStoreFor(world);
    const nowTick = world.tick;
    const hooks: StatusWorldHooks = {
      nearestEnemyWithin: () => null, // M4's spatial query; no enemies at M2.
      dealDamageTo: (target, amount, element, bypass): void => {
        queueStatusDamage(world, target, amount, element, bypass);
      },
    };
    store.forEachAscending((_handle, container) => {
      // Expiry is evaluated after damage application each tick, in ascending
      // creation order (R-8.1); the container ticks due periodic instances after
      // its expiry pass (03 §9's within-tick order).
      container.advanceAndExpire(nowTick, () => undefined);
      container.tick(nowTick, hooks);
    });
  },
};
