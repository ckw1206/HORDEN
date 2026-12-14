/**
 * `sim/systems/status-effect-system` — the registered `StatusEffectSystem`
 * (`02` §5.3 row 11, §5.4; `10-modules.md` §3.1's `sim/systems`).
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
 * **Per-world state.** The containers live in the world's own `StatusEffects`
 * store (`world.stores.byName.get("StatusEffects")`, built by `sim/bootstrap`),
 * so two sims in one process never share status state and the `R-16.5` fold reads
 * the store the system writes (`02` §7.4). There is no per-system
 * `WeakMap`. The store's traversal is ascending entity index (`R-16.4`).
 *
 * **Determinism (`AGENTS.md` §4).** The system allocates nothing per container
 * on the hot path; the container's tick and expiry walk their instance arrays in
 * place. Periodic ticks enqueue through the world's own damage queue, resolved
 * by `DamageSystem` on the following step, so no RNG is drawn here (`R-6.10`).
 */

import { EFFECT_KINDS } from "@/content/keys";
import { idx } from "@/core/ecs";
import type { EntityHandle } from "@/core/ids";
import type { World } from "../bootstrap";
import type { Sim } from "../bootstrap";
import { createDamageInstance, StatusStore } from "../combat";
import type { StatusInstance, StatusSource, StatusWorldHooks } from "../combat";
import { canReceiveStatus } from "../combat";
import { heartwoodStatusDurationMult } from "../heartwoods";
import { playerHandleOf } from "../player";
import { phaseMask, type SystemDef } from "./system-def";

/** The status store for `world`, read from the world's own store set. */
export function statusStoreFor(world: World): StatusStore {
  const store = world.stores.byName.get("StatusEffects");
  if (store === undefined) {
    throw new Error(
      'sim: world.stores.byName has no "StatusEffects" store (sim/bootstrap buildStores)',
    );
  }
  return store as StatusStore;
}

/**
 * Queue one status tick (or arc) as a damage instance against `target`
 * (`R-8.2`, `R-8.5`). A status tick skips attacker pools and crit
 * (`ignoresAttackerPools` / `critEligible` false) and bypasses shields only for
 * Poison (`R-7.3`), which the caller's `bypassShield` encodes.
 */
export function queueStatusDamage(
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
 * Apply one status to `handle` on behalf of a caller, emitting `StatusApplied`
 * (`R-8.2`) and honouring the eligibility gate (`R-8.2`: no status on a `DYING`
 * or invulnerable entity) and the capped-to-zero gate (`R-8.11`). Returns the
 * applied instance, or `null` when the application was skipped or substituted.
 * The caller passes `alive`/`invulnerable`/`cappedToZero` resolved from its own
 * components; this is the single sink where the runtime rules take effect.
 */
export function applyStatusToEntity(
  sim: Sim,
  handle: EntityHandle,
  kind: import("@/content/keys").EffectKind,
  source: StatusSource,
  flags: { alive: boolean; invulnerable: boolean; cappedToZero: boolean },
  hooks?: StatusWorldHooks,
): StatusInstance | null {
  if (!canReceiveStatus(flags) || flags.cappedToZero) return null;
  const store = statusStoreFor(sim.world);
  const container = store.containerFor(handle);
  // `R-22.7`: a heartwood lengthens the statuses the player applies, never ones applied to the player.
  const durationMult =
    source.sourceHandle !== null && source.sourceHandle === playerHandleOf(sim.world)
      ? heartwoodStatusDurationMult(sim.world.progression.heartwoods)
      : 1;
  const instance = container.applyStatus(kind, source, hooks, durationMult);
  if (instance !== null) {
    // `StatusApplied`'s payload names its status kind `statusKind` (`02` §8.2): the field is not named `kind` because `GameEvent`
    // intersects the envelope's discriminant `kind` with the payload, collapsing
    // it to `never` for `StatusApplied`. The catalogue is the owner of the name and
    // now matches this emit, so no assertion is needed.
    sim.events.emit({
      kind: "StatusApplied",
      tick: source.nowTick,
      targetHandle: handle,
      statusKind: instance.kind,
      stacks: instance.stacks,
      sourceHandle: instance.sourceHandle ?? handle,
    });
  }
  return instance;
}

/** The kinds whose instances expired in the container being advanced, one bit per `EFFECT_KINDS` entry. */
let expiredMask = 0;
function markExpired(instance: StatusInstance): void {
  expiredMask |= 1 << EFFECT_KINDS.indexOf(instance.kind);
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
    const enemies = world.stores.byName.get("Enemy") as
      { archetypeCodeAt(index: number): number | undefined } | undefined;
    store.forEachAscending((handle, container) => {
      // `R-8.6`/`R-11.18`: the Freeze-Immunity window derives from the owner's
      // hashed `archetypeId` code, read here and not stored per enemy.
      container.archetypeCode = enemies?.archetypeCodeAt(idx(handle)) ?? -1;
      // Expiry is evaluated after damage application each tick, in ascending
      // creation order (R-8.1); the container ticks due periodic instances after
      // its expiry pass (03 §9's within-tick order).
      expiredMask = 0;
      container.advanceAndExpire(nowTick, markExpired);
      // D-711: tell the render a kind is gone once its last instance expires, so a thawed
      // monster stops holding its frozen pose while it walks.
      if (expiredMask !== 0) {
        for (let k = 0; k < EFFECT_KINDS.length; k += 1) {
          const kind = EFFECT_KINDS[k]!;
          if ((expiredMask & (1 << k)) !== 0 && container.countOf(kind) === 0) {
            sim.events.emit({
              kind: "StatusExpired",
              tick: nowTick,
              targetHandle: handle,
              statusKind: kind,
            });
          }
        }
      }
      container.tick(nowTick, hooks);
    });
  },
};
