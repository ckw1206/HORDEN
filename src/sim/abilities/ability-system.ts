/**
 * `sim/abilities/ability-system` — the registered `AbilitySystem` (`02` §5.3
 * row 7; `10-modules.md` §3.2's `sim/systems/ability-system` row; M3 T42).
 *
 * One `SystemDef` whose body walks the run's ability slots each tick and decides
 * which abilities fire. The decision logic lives in `sim/abilities/firing` and
 * is pure; this file is only the per-tick driver, so the firing rules have one
 * implementation and a test can exercise them without a whole sim.
 *
 * **Order.** `02` §5.3 numbers it 7 — after `TargetingSystem` (6) and before
 * `ProjectileSystem` (8), so a cast sees the tick's resolved target and its
 * projectiles are integrated the same tick. With `ORDER_GAP = 100` the key is
 * `700`.
 *
 * **Phase.** `02` §5.4 gives it `RUN_ACTIVE` only.
 *
 * **Where slots live.** The run's {@link AbilitySlots} are the `world.slots`
 * member (`02` §2.2), a **`World` row** rather than the per-world `WeakMap` this
 * module held before task 49: the `R-16.5` hash folds the world, so a side
 * channel it cannot see would let a run gain/level/evolve an ability without the
 * replay hash moving. {@link setAbilitySlots} is the run-start/apply path
 * (`R-5.2`, `R-10.9`, `R-10.12`); `null` slots mean an idle system — there is
 * simply nothing to fire, which is the honest state of a world whose loadout has
 * not been built.
 *
 * **Determinism (`AGENTS.md` §4, `R-16.4`).** The body allocates nothing on the
 * hot path: it reads the slots, ticks the existing instances' cooldowns and
 * re-anchors the ready ones. No unseeded random source, no wall clock, no key
 * order. The fire order is `R-5.5`'s, computed in `firing`.
 *
 * **Scope (`15` §5 M3 T42, `AGENTS.md` §5).** This task ships the trigger
 * decision, the fire ordering, the multi-hit schedule and the `R-5.14` step-3
 * status wiring. The seven behaviour *implementations* (projectile/AoE emission)
 * and the loadout construction are their own tasks; firing here re-anchors the
 * instance cooldown, which is the `R-5.3` state a fire leaves behind, and does
 * not fabricate an effect it cannot produce.
 */

import type { Sim, World } from "../bootstrap";
import { phaseMask, runTimerAdvances, type SystemDef } from "../systems/system-def";
import { planFires, tickAbilityCooldowns } from "./firing";
import { expireSummons, summonStoreFor } from "./summon";
import type { AbilityInstance } from "./instance";
import type { AbilitySlots } from "./slots";

/**
 * The run's ability slots for `world`, or `null` when no loadout has been built
 * (run start has not run). A `null` result is an idle system, not a placeholder:
 * the slots are built by the loadout path (`R-5.2`) and there is nothing to fire
 * before that. Reads the `world.slots` row (`02` §2.2) — a `World` member, so the
 * `R-16.5` hash folds the run's real ability layout (task 49).
 */
export function abilitySlotsFor(world: World): AbilitySlots | null {
  return world.slots;
}

/**
 * Set the run's ability slots for `world` (`R-5.2` run start, `R-10.9` on a
 * new-ability apply, `R-10.12` on evolution). The loadout owns the slots object;
 * this just publishes it to the `world.slots` row the firing path and the hash
 * read. The row is the **only** home for the layout (task 49 removed the T42
 * `WeakMap`): a second source of truth for one value is the defect task 49
 * closes.
 */
export function setAbilitySlots(world: World, slots: AbilitySlots): void {
  world.slots = slots;
}

/**
 * A per-instance target-existence answer (`R-5.6`). Injected rather than hard-
 * wired so the firing path's `R-5.3` "while a valid target exists" clause has one
 * source that the targeting pipeline can supply once it writes per-slot targets.
 */
export type TargetOracle = (instance: AbilityInstance) => boolean;

/** Per-world target oracles. Absent means "read the tick's `Target` store". */
const targetOracleByWorld = new WeakMap<object, TargetOracle>();

/**
 * Publish the target-existence oracle for `world`. The targeting wiring calls
 * this once a per-slot `Target` store is the source; until then the default
 * reads that store directly.
 */
export function setAbilityTargetOracle(world: World, oracle: TargetOracle): void {
  targetOracleByWorld.set(world, oracle);
}

/**
 * The `AbilitySystem` descriptor (`02` §5.1/§5.3). Its `run` advances every
 * instance's cooldown while the run timer advances (`R-14.3`), then fires the
 * ready instances in `R-5.5` order — all of them on the same tick, because
 * `R-5.4` fixes no global cooldown.
 *
 * The target predicate is the world's {@link TargetOracle} if one is published;
 * otherwise it reads the tick's `Target` store for the instance's slot (`R-5.6`).
 * With no targets the predicate is false and nothing fires — the honest `R-5.3`
 * behaviour ("while a valid target exists"), not a fabricated fire.
 */
export const AbilitySystem: SystemDef = {
  id: "AbilitySystem",
  order: 700,
  phaseMask: phaseMask("RUN_ACTIVE"), // 02 §5.4: RUN_ACTIVE only
  needsRender: false,
  run(sim: Sim): void {
    // R-5.16: advance every summon's lifetime and queue the expired ones for the
    // CleanupSystem drain (the normal free path). This runs whether or not a
    // loadout exists, so a summon already spawned is never stranded. No new
    // system: the summon lifetime is swept here, as 02 §4.4 says ("swept by
    // ability/AI"). `expireSummons` allocates nothing when there are no live
    // summons (the store's `tickLifetimes` returns a shared empty array), so a
    // summonless tick adds no allocation to the hot path (AGENTS.md §4).
    expireSummons(summonStoreFor(sim.world), sim.world.queues.destroy);

    const slots = abilitySlotsFor(sim.world);
    if (slots === null) return;

    // R-14.3: cooldowns tick only while the run timer advances, via the one
    // predicate that owns the rule (`sim/step`).
    tickAbilityCooldowns(slots, sim.world.run.phase, runTimerAdvances);

    // R-5.6: a valid target is a resolved handle for the instance's slot. The
    // targeting pass (order 6) writes it before this system runs; when no
    // per-slot Target store exists yet, the world's oracle (absent by default)
    // decides. Both are read-side only — this classifies, it does not select.
    const oracle = targetOracleByWorld.get(sim.world);
    const hasTarget = oracle ?? ((instance: AbilityInstance) => hasResolvedTarget(sim, instance));
    const firing = planFires(slots, hasTarget);

    // R-5.4/R-5.5: fire every ready instance this tick, in the order `planFires`
    // returned. `R-5.3`'s "since its last fire" anchor is re-set here.
    for (let i = 0; i < firing.length; i += 1) {
      firing[i]!.startCooldown();
    }
  },
};

/**
 * Whether the instance's slot has a resolved target (`R-5.6`). Reads the `Target`
 * store row the targeting pass wrote; a missing store, row or zero handle means
 * no target. A hot-path read that allocates nothing.
 */
function hasResolvedTarget(sim: Sim, instance: AbilityInstance): boolean {
  const store = sim.world.stores.byName.get("Target") as
    { get(index: number): { targetHandle: number } | undefined } | undefined;
  if (store === undefined) return false;
  const row = store.get(instance.slotIndex);
  return row !== undefined && row.targetHandle !== 0;
}
