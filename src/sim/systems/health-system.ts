/**
 * `sim/systems/health-system` — the registered `HealthSystem` (`01-core-rules.md`
 * `R-7.2`; `03-combat.md` §10). One `SystemDef` that, once per fixed
 * step, applies each entity's health regen (`R-7.2`) and observes the death
 * transition — an entity whose `health` reached `≤ 0` enters `DYING` and emits
 * `EntityDied` on that tick (`R-7.6`). Systems are data-registered, not
 * hardcoded in a loop (charter §2.4): this file is the system;
 * `sim/systems/registry.ts` holds the one-line `REGISTRY_DEFS` entry (`02` §5.6).
 *
 * **Order.** `R-7.2` applies regen once per tick and `R-7.6`'s death is observed
 * after damage resolved, so this system sits after `DamageSystem` (1000) and
 * before `StatusEffectSystem` (1100): the damage applied this tick is what the
 * death check reads. The order key is `1050`.
 *
 * **Phase.** Regen and death observation are gameplay; `RUN_ACTIVE` only
 * (`02` §5.4's combat slice).
 *
 * **Per-world state.** Health records live in the world's own `Health` store
 * (`world.stores.byName.get("Health")`, built by `sim/bootstrap`; `02` §7.4),
 * so `targeting-system`, `damage-system`, `collision-system` and `cleanup-system`
 * all reach **the same** store the `R-16.5` fold hashes. There is no per-system
 * `WeakMap`: one store set per world is what makes "the systems' health" and "the
 * hashed health" the same value instead of a split brain.
 *
 * **Determinism (`AGENTS.md` §4).** The store's traversal is ascending entity
 * index (`R-2.11`). Regen is arithmetic over floats — no transcendental
 * (`R-16.6`), no key-order iteration, no allocation on the hot path.
 */

import { stepCoopRevive } from "./coop-down";
import type { GameEvent } from "@/core/events";
import type { EntityHandle } from "@/core/ecs";
import { TICKS_PER_SECOND } from "@/core/time";
import type { Sim, World } from "../bootstrap";
import { HealthStore, applyRegen, enterDying, isActive, shouldEnterDying } from "../combat";
import { healPlayer, playerHandleOf } from "../player";
import {
  grantedShieldDrainPerSecond,
  runHealingEffectiveness,
  runHealthRegenPerSecond,
} from "../progression";
import { phaseMask, type SystemDef } from "./system-def";

/** The health store for `world`, read from the world's own store set. */
export function healthStoreFor(world: World): HealthStore {
  const store = world.stores.byName.get("Health");
  if (store === undefined) {
    throw new Error('sim: world.stores.byName has no "Health" store (sim/bootstrap buildStores)');
  }
  return store as HealthStore;
}

/**
 * `R-7.2`/`R-7.6`: apply one tick of regen to every damageable entity, then arm
 * the `DYING` clock and emit `EntityDied` for each entity whose `health` reached
 * `≤ 0` and was not already dying. Emitting only on the `NO_TICK → set`
 * transition is what makes `EntityDied` fire **exactly once**, on the tick death
 * is first observed (`R-7.6`), even if later damage lands during `DYING`.
 */
export function stepHealth(sim: Sim, dt: number): void {
  const { world } = sim;
  const store = healthStoreFor(world);
  const nowTick = world.tick;
  stepPlayerUpgradeEffects(sim, dt);
  // D-706: in a defense run a fallen hero comes back only by a revive bought at the altar.
  if (sim.defense === undefined) stepCoopRevive(sim);
  store.forEachAscending((handle, record) => {
    // R-7.6: a DYING (or invulnerable) entity stops acting — it is excluded
    // from the acting pass, so its regen does not run.
    if (isActive(record, nowTick)) applyRegen(record, dt);
    // R-7.6: the tick health ≤ 0 is first observed, EntityDied fires and the
    // DYING clock starts. A later lethal hit in the window changes nothing.
    if (shouldEnterDying(record, nowTick)) {
      enterDying(record, nowTick);
      emitEntityDied(sim, handle);
    }
  });
}

/**
 * `R-7.2`/`R-7.3` — the per-tick effects of the player's run upgrades. The
 * regen the run's modifiers supply heals through `healPlayer`, so
 * `healingEffectiveness` scales it (`R-7.10`); a granted shield drains at the
 * rate that makes each grant last its authored duration. The player's own
 * `Health` row keeps `healthRegenPerSecond` 0, so `applyRegen` adds nothing on
 * top. An inactive (dying or invulnerable) player gets neither (`R-7.6`).
 */
function stepPlayerUpgradeEffects(sim: Sim, dt: number): void {
  const { world } = sim;
  const handle = playerHandleOf(world);
  if (handle === undefined) return;
  const record = healthStoreFor(world).peek(handle);
  if (record === undefined || !isActive(record, world.tick)) return;
  const run = world.progression;
  const regen = runHealthRegenPerSecond(run);
  if (regen > 0) healPlayer(world, regen * dt, runHealingEffectiveness(run));
  if (record.shield > 0) {
    const next = record.shield - grantedShieldDrainPerSecond(run) * dt;
    record.shield = next > 0 ? next : 0;
  }
}

/**
 * `R-7.6`: emit `EntityDied`. The payload's `sourceHandle` is the killer; the
 * health path observes death without tracking the killer, so it reports the
 * victim itself as the source (a neutral, always-live handle). `EntityDied`'s
 * payload does **not** collide with the D1 discriminant (`02` §8.2), so no
 * workaround is needed here.
 */
function emitEntityDied(sim: Sim, handle: EntityHandle): void {
  sim.events.emit({
    kind: "EntityDied",
    tick: sim.world.tick,
    handle,
    sourceHandle: handle,
  } satisfies GameEvent<"EntityDied">);
}

/**
 * The `HealthSystem` descriptor (`02` §5.1). Its `run` applies one tick of regen
 * and observes the death transition (`R-7.2`, `R-7.6`).
 */
export const HealthSystem: SystemDef = {
  id: "HealthSystem",
  order: 1050,
  phaseMask: phaseMask("RUN_ACTIVE"), // 02 §5.4: gameplay, RUN_ACTIVE only
  needsRender: false,
  run(sim: Sim): void {
    // One tick is 1 / TICKS_PER_SECOND seconds (R-1.1); `dt` is seconds (R-7.2).
    stepHealth(sim, 1 / TICKS_PER_SECOND);
  },
};
