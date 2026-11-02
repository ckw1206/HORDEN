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

import type { AbilityDef } from "@/content/abilities";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import type { Sim, World } from "../bootstrap";
import { projectileStoreFor } from "../systems/projectile-system";
import { phaseMask, runTimerAdvances, type SystemDef } from "../systems/system-def";
import { planFires, tickAbilityCooldowns } from "./firing";
import { expireSummons, summonStoreFor } from "./summon";
import type { AbilityInstance } from "./instance";
import { abilitySlotsFor, type AbilitySlots } from "./slots";
import { fireInstance, fireScratchFor } from "./behaviors/dispatch";
import { homingTargetForMotion } from "./behaviors/projectile";
import { casterHandleFor, resolveFireAim, slotHasTarget } from "./targeting-side";
import { idx } from "@/core/ecs";

/**
 * The loaded ability catalogue, keyed by id — the one lookup the firing path
 * needs to resolve an instance's `defId` to its immutable record (`04` §5.1: the
 * instance carries the id, never a copy of the def). Built once at module load;
 * the catalogue is frozen content (`R-16.8`), so this map is never stale.
 *
 * The pattern is `sim/systems/damage-system`'s and `level-up-system`'s; the map
 * is only ever read by key, never iterated, so no key order decides a result
 * (`AGENTS.md` §4).
 */
const ABILITY_BY_ID: ReadonlyMap<string, AbilityDef> = abilityDefsById(ABILITY_DEFS);

// `task-15` Seam 4 moved the two `slots`-row accessors into `./slots`, the leaf
// that owns the row's type. They are re-exported here so every existing consumer
// of this module keeps working unchanged (`10` §4.1: the public entrypoint is
// stable). The move is what breaks the `bootstrap → start-loadout-caller →
// loadout → sim/abilities/ability-system → sim/bootstrap` cycle: this module
// imports `Sim`, so a consumer of the accessor that must not reach `bootstrap`
// cannot import it from here.
export { abilitySlotsFor, setAbilitySlots } from "./slots";
export type { AbilitySlotsWorldSlice } from "./slots";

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

    // R-5.6: enqueue this tick's targeting request per active instance, so the
    // targeting pass (order 6) can resolve a handle and write it into the `Target`
    // store this system reads on the NEXT tick. The request channel is
    // `sim.targetRequests` — `02` §5.3 rows 6/7 and `targeting-system`'s own
    // docstring name this system as its filler, and before this change **nothing
    // pushed a request and no `Target` store existed**, so `R-5.6` could never
    // resolve and `planFires` saw no target on any tick.
    //
    // Note the ordering consequence, which is `02` §5.3's and not a defect: this
    // system runs at 700, *after* targeting at 600, so a request enqueued here is
    // drained on the next tick. That is the design's own row order, and it costs
    // one tick of latency per target refresh — the same shape `R-5.3`'s interval
    // triggers already assume.
    enqueueTargetRequests(sim, slots);

    // R-5.6: a valid target is a resolved handle for the instance's slot. The
    // targeting pass (order 6) writes it before this system runs; when no
    // per-slot Target store exists yet, the world's oracle (absent by default)
    // decides. Both are read-side only — this classifies, it does not select.
    const oracle = targetOracleByWorld.get(sim.world);
    const hasTarget = oracle ?? ((instance: AbilityInstance) => hasResolvedTarget(sim, instance));
    const firing = planFires(slots, hasTarget);

    // R-5.4/R-5.5: fire every ready instance this tick, in the order `planFires`
    // returned. This is the half that was missing: before it, the loop below
    // called `startCooldown()` on each ready instance and **produced nothing**, so
    // the player could not damage anything and `R-1.11(a)`'s victory path was
    // unreachable.
    //
    // Per instance: resolve the muzzle/aim (`R-5.6` via the `Target` row the
    // targeting pass wrote), invoke the def's behaviour through the registry
    // (`R-5.8`), and anchor the cooldown to the value the behaviour reports
    // (`R-5.3`). Every scratch object is per-world and reused, so this allocates
    // nothing on the hot path (`AGENTS.md` §4).
    if (firing.length === 0) return;
    const scratch = fireScratchFor(sim.world, ABILITY_DEFS);
    const emission = scratch.emission;
    emission.store = projectileStoreFor(sim.world);
    emission.stream = sim.world.rng.STREAM_COMBAT;
    const aim = scratch.aim;

    for (let i = 0; i < firing.length; i += 1) {
      const instance = firing[i]!;
      const def = ABILITY_BY_ID.get(instance.defId);
      // An unknown def id is a content defect the loader rejects (`11` §5.2); it
      // is skipped here rather than throwing mid-tick, and the instance is left
      // unanchored so the miss stays visible instead of being credited a cadence.
      if (def === undefined) continue;

      // `R-5.6`: the muzzle and the already-selected target for this slot.
      if (!resolveFireAim(sim, instance.slotIndex, aim) || aim.ownerHandle === null) continue;
      emission.ownerHandle = aim.ownerHandle;
      emission.originX = aim.originX;
      emission.originY = aim.originY;
      emission.originZ = aim.originZ;
      emission.aimRad = aim.aimRad;
      // `R-5.8`: only a homing projectile carries a target to steer toward.
      emission.homingTarget = homingTargetForMotion(def.motion, aim.homingTarget);

      fireInstance(instance, def, scratch);
      // `R-5.3`: "since its last fire". Anchored after the fire, from the
      // instance's own cadence — the one place that value is read.
      instance.startCooldown();
    }
  },
};

/**
 * Whether the instance's slot has a resolved target (`R-5.6`). Reads the `Target`
 * store row the targeting pass wrote; a missing store, row or zero handle means no
 * target. Delegates to `./targeting-side`, so the read rules have one home.
 */
function hasResolvedTarget(sim: Sim, instance: AbilityInstance): boolean {
  return slotHasTarget(sim, instance.slotIndex);
}

/**
 * `R-5.6` — enqueue one targeting request per active instance that can fire,
 * filling the `sim.targetRequests` channel `TargetingSystem` (order 600) drains.
 *
 * **Why the ability system is the filler.** `targeting-system`'s own docstring
 * names it: *"the requests a tick accumulates live in `sim.targetRequests`, a flat
 * append-only list the ability system (T25) fills"*. Before this change nothing in
 * `src/` pushed a request, so `TargetingSystem` returned early on every tick and no
 * `Target` row was ever written.
 *
 * **Which instances request.** Those that fire automatically (`interval` /
 * `cooldown`); a `manual` ultimate is caller-driven (`R-5.15`) and asks for a
 * target when it is triggered, not on every tick. A passive has no trigger.
 *
 * **The origin is the caster's muzzle**, read through the same transform the fire
 * path uses, so selection and emission agree on where the ability is.
 *
 * Requests are plain objects appended to a per-tick list that is emptied within the
 * tick (`targeting-system` sets `requests.length = 0`), so this is not gameplay
 * state and not part of the `R-16.5` fold. It does allocate one small object per
 * requesting instance per tick: that is the channel's declared shape — the list is
 * `Sim`'s, deliberately not `World`'s, exactly because its contents are a per-tick
 * work item rather than hashed state. Building a pool for it is a separate
 * optimisation with its own measurement, and is not attempted here.
 */
function enqueueTargetRequests(sim: Sim, slots: AbilitySlots): void {
  const requests = sim.targetRequests;
  const origin = casterOrigin(sim);
  const active = slots.active;
  for (let i = 0; i < active.length; i += 1) {
    const instance = active[i];
    if (instance === null || instance === undefined) continue;
    if (!instance.firesAutomatically) continue;
    const def = ABILITY_BY_ID.get(instance.defId);
    if (def === undefined) continue;
    requests.push({
      requesterIndex: instance.slotIndex,
      origin: { x: origin.x, y: origin.y, z: origin.z },
      // `R-5.7`: the service adds `RANGE_EPSILON_M` itself.
      rangeM: def.range,
      targetFilter: def.targetFilter,
      requireLineOfSight: def.requireLineOfSight,
      strategy: def.targetStrategy,
    });
  }
}

/**
 * The caster's muzzle position for a targeting request (`R-5.6`'s "ability
 * origin"). Read from the caster's `Transform` row, with the `progression`
 * mirror as the fallback the movement system keeps in step — the same source the
 * fire path reads, so selection and emission cannot disagree about the origin.
 *
 * Returns a shared zeroed record when there is no caster: a request against a
 * missing origin resolves to no candidate, which is the honest outcome rather
 * than a fabricated position.
 */
const NO_ORIGIN = { x: 0, y: 0, z: 0 };

function casterOrigin(sim: Sim): { x: number; y: number; z: number } {
  const caster = casterHandleFor(sim);
  if (caster === null) return NO_ORIGIN;
  const transform = sim.world.stores.byName.get("Transform") as
    | { get(index: number): Record<string, number> | undefined }
    | undefined;
  const row = transform?.get(idx(caster));
  if (row === undefined) {
    return { x: sim.world.progression.playerX, y: 0, z: sim.world.progression.playerZ };
  }
  return { x: row["x"] ?? 0, y: row["y"] ?? 0, z: row["z"] ?? 0 };
}
