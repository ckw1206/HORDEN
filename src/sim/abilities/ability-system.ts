/**
 * `sim/abilities/ability-system` — the registered `AbilitySystem` (`02` §5.3
 * row 7; `10-modules.md` §3.1, L2).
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
 * member (`02` §2.2), a **`World` row** rather than a per-world `WeakMap`: the
 * `R-16.5` hash folds the world, so a side channel it cannot see would let a run
 * gain/level/evolve an ability without the replay hash moving. `null` slots mean
 * an idle system.
 *
 * **Casts.** Every `DeliveryKind` has a behaviour (`behaviors/table`). An
 * automatic ability fires when its trigger is met and a target exists (`R-5.3`); a
 * `self_centered` ability has no target id (`R-5.6`), so it is ready while a
 * hostile unit is within its reach of the caster. The ultimate fires on the
 * latched `ULTIMATE` rising edge — consumed exactly once per frame through
 * `sim/input-edges` (R-18.2) — when its cooldown is ready and it is not blocked
 * (`R-5.15`, `R-5.17`), emitting `UltimateUsed`. Persistent zones
 * (`sim/systems/ability-zones`) tick after the casts, so a zone placed this tick
 * delivers its first wave this tick.
 *
 * **Determinism (`AGENTS.md` §4, `R-16.4`).** The body allocates nothing on the
 * hot path: targeting requests are preallocated per world and rewritten in place,
 * and every scratch record is reused. No unseeded random source, no wall clock, no
 * key order. The fire order is `R-5.5`'s, computed in `firing`.
 */

import { heartwoodProjectileAdd } from "@/sim/heartwoods";
import type { AbilityDef } from "@/content/abilities";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import type { EffectKind } from "@/content/keys";
import type { AbilityDefId, EntityHandle } from "@/core/ids";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import { atan2Of, sinCosOf, type SinCos } from "@/core/math";
import type { Sim, World } from "../bootstrap";
import { RANGE_EPSILON_M } from "../combat/targeting";
import { takeEdgesForTick } from "../input-edges";
import {
  BASIC_ATTACK_INTERVAL_FLOOR_TICKS,
  expireRunBuffs,
  runBasicAttackIntervalFactor,
  runSkillCooldownFactor,
} from "../progression/derived-stats";
import { CONTROLLER_STUNNED } from "../player";
import type { PlayerStore } from "../combat";
import { idx } from "@/core/ecs";
import { gatherHostiles } from "../systems/ability-targets";
import { tickAbilityZones } from "../systems/ability-zones";
import { projectileStoreFor } from "../systems/projectile-system";
import { statusStoreFor } from "../systems/status-effect-system";
import {
  phaseMask,
  runTimerAdvances,
  schedulingPhase,
  type SystemDef,
} from "../systems/system-def";
import { isUltimateUsable, planFires, tickAbilityCooldowns } from "./firing";
import { expireSummons, summonStoreFor } from "./summon";
import { TRIGGER_USES_SKILL_COOLDOWN, type AbilityInstance } from "./instance";
import { abilitySlotsFor, type AbilitySlots } from "./slots";
import { fireInstance, fireScratchFor, type FireScratch } from "./behaviors/dispatch";
import { homingTargetForMotion } from "./behaviors/projectile";
import { resolveAbilityStats } from "./resolve-stats";
import { arrowAttributeActingOn, arrowAttributeBounces } from "./arrow-attribute";
import { createAbilityStats } from "./stats";
import { tuningCooldownMult } from "./tunings";
import {
  casterHandleFor,
  resolveFireAim,
  slotHasTarget,
  strategyUsesTargetRow,
  targetHandleFor,
} from "./targeting-side";

/**
 * The loaded ability catalogue, keyed by id — the one lookup the firing path
 * needs to resolve an instance's `defId` to its immutable record (`04` §5.1: the
 * instance carries the id, never a copy of the def). Only ever read by key, never
 * iterated, so no key order decides a result (`AGENTS.md` §4).
 */
const ABILITY_BY_ID: ReadonlyMap<string, AbilityDef> = abilityDefsById(ABILITY_DEFS);

// The two `slots`-row accessors live in `./slots`, the leaf that owns the row's
// type, and are re-exported here so the public entrypoint stays stable (`10`
// §4.1). The split keeps the `bootstrap → start-loadout-caller → loadout →
// sim/abilities/ability-system → sim/bootstrap` path acyclic.
export { abilitySlotsFor, setAbilitySlots } from "./slots";
export type { AbilitySlotsWorldSlice } from "./slots";

/**
 * A per-instance target-existence answer (`R-5.6`). Injected rather than hard-
 * wired so a test can force readiness.
 */
export type TargetOracle = (instance: AbilityInstance) => boolean;

/** Per-world target oracles. Absent means "read the tick's `Target` store". */
const targetOracleByWorld = new WeakMap<object, TargetOracle>();

/** Publish the target-existence oracle for `world`. */
export function setAbilityTargetOracle(world: World, oracle: TargetOracle): void {
  targetOracleByWorld.set(world, oracle);
}

/** A targeting request owned by the pool below, rewritten in place each tick. */
interface PooledRequest {
  requesterIndex: number;
  origin: { x: number; y: number; z: number };
  rangeM: number;
  targetFilter: "enemy" | "player";
  requireLineOfSight: boolean;
  strategy: AbilityDef["targetStrategy"];
  aimDir: { x: number; y: number; z: number };
}

const requestPoolByWorld = new WeakMap<object, PooledRequest[]>();

/** Scratch for the request range, so a request needs no stats allocation. */
const requestStats = createAbilityStats();

/**
 * The `AbilitySystem` descriptor (`02` §5.1/§5.3). Advances every instance's
 * cooldown while the run timer advances (`R-14.3`), fires the ready instances in
 * `R-5.5` order (all on the same tick, `R-5.4`), casts the ultimate on its
 * button, then ticks the persistent zones.
 */
export const AbilitySystem: SystemDef = {
  id: "AbilitySystem",
  order: 700,
  phaseMask: phaseMask("RUN_ACTIVE"), // 02 §5.4: RUN_ACTIVE only
  needsRender: false,
  run(sim: Sim, input: InputFrame): void {
    // R-5.16: advance every summon's lifetime and queue the expired ones for the
    // CleanupSystem drain. Runs whether or not a loadout exists, so a summon
    // already spawned is never stranded.
    expireSummons(summonStoreFor(sim.world), sim.world.queues.destroy);

    // R-21.9: a self buff's entries leave the pools when their window ends.
    expireRunBuffs(sim.world.progression, sim.world.tick);

    const slots = abilitySlotsFor(sim.world);
    if (slots === null) return;

    // R-14.3: cooldowns tick only while the run timer advances.
    tickAbilityCooldowns(slots, schedulingPhase(sim), runTimerAdvances);

    // R-5.6: enqueue this tick's targeting requests (resolved next tick — the
    // design's own row order, one tick of latency per target refresh).
    enqueueTargetRequests(sim, slots, input);

    const scratch = fireScratchFor(sim.world, ABILITY_DEFS);
    const oracle = targetOracleByWorld.get(sim.world);
    const hasTarget =
      oracle ?? ((instance: AbilityInstance) => hasReadyTarget(sim, instance, scratch));
    const firing = planFires(slots, hasTarget);
    const ultimatePressed =
      slots.ultimate !== null &&
      (takeEdgesForTick(sim.systemScratch.inputEdges, input) & INPUT_BUTTON.ULTIMATE) !== 0;

    // R-8.9: a stunned caster fires nothing; cooldowns have already ticked above, and the
    // ultimate edge is consumed either way.
    if ((firing.length > 0 || ultimatePressed) && !casterIsStunned(sim)) {
      bindScratch(sim, scratch);
      // R-5.4/R-5.5: every ready instance fires this tick, in `planFires` order.
      for (let i = 0; i < firing.length; i += 1) {
        castInstance(sim, scratch, firing[i]!, input);
      }
      if (ultimatePressed) castUltimate(sim, scratch, slots.ultimate!, input);
    }

    // R-5.13: persistent zones deliver their due waves.
    tickAbilityZones(sim);
  },
};

/** `R-20.13` — the run's reach ceiling: its class's `attackRangeMax`, none without a class record. */
function reachOf(sim: Sim): number {
  return sim.world.playerClass?.attackRangeMax ?? Number.POSITIVE_INFINITY;
}

/** Point the reused scratch at this tick's world and caster. */
function bindScratch(sim: Sim, scratch: FireScratch): void {
  const emission = scratch.emission;
  emission.store = projectileStoreFor(sim.world);
  emission.stream = sim.world.rng.STREAM_COMBAT;
  const area = scratch.area;
  area.sim = sim;
  area.ownerHandle = casterHandleFor(sim);
  const progression = sim.world.progression;
  area.originX = progression.playerX;
  area.originY = progression.playerY;
  area.originZ = progression.playerZ;
}

/** Fire one ready automatic instance (`R-5.3`, `R-5.8`), anchoring its cooldown. */
function castInstance(
  sim: Sim,
  scratch: FireScratch,
  instance: AbilityInstance,
  input: InputFrame,
): void {
  // An unknown def id is a content defect the loader rejects (`11` §5.2); it is
  // skipped rather than thrown mid-tick, and left unanchored so the miss is visible.
  const def = ABILITY_BY_ID.get(instance.defId);
  if (def === undefined) return;

  const area = scratch.area;
  const aim = scratch.aim;
  const emission = scratch.emission;
  resolveAbilityStats(
    def,
    instance.level,
    sim.world.progression.tunings,
    reachOf(sim),
    scratch.stats,
  );
  // `R-22.7`: a heartwood adds projectiles to the class's basic attack only.
  if (sim.world.playerClass?.basicAttackId === def.id) {
    scratch.stats.projectileCount += heartwoodProjectileAdd(sim.world.progression.heartwoods);
  }
  // `R-21.14`, `R-21.6`: the active arrow attribute's bounces ride the basic attack.
  const attribute = arrowAttributeActingOn(
    sim.world.progression.appliedCounts,
    sim.world.playerClass,
    def.id,
  );
  if (attribute !== null) {
    scratch.stats.bounceCount += arrowAttributeBounces(sim.world.progression.tunings, attribute);
  }
  scratch.context.stats = scratch.stats;

  if (strategyUsesTargetRow(def.targetStrategy)) {
    // `R-5.6`: the muzzle and the already-selected target for this slot.
    if (!resolveFireAim(sim, instance.slotIndex, aim) || aim.ownerHandle === null) return;
    emission.ownerHandle = aim.ownerHandle;
    emission.originX = aim.originX;
    emission.originY = aim.originY;
    emission.originZ = aim.originZ;
    emission.aimRad = aim.aimRad;
    // `R-5.8`: only a homing projectile carries a target to steer toward.
    emission.homingTarget = homingTargetForMotion(def.motion, aim.homingTarget);
    area.originX = aim.originX;
    area.originY = aim.originY;
    area.originZ = aim.originZ;
    area.targetHandle = targetHandleFor(sim, instance.slotIndex);
    if (def.aimInherit) {
      sinCosOf(input.aimYaw, trig);
      area.aimX = trig.sin;
      area.aimZ = trig.cos;
    } else {
      sinCosOf(aim.aimRad, trig);
      area.aimX = trig.cos;
      area.aimZ = trig.sin;
    }
  } else {
    // `R-5.6` `self_centered`: origin = the caster, no target id.
    if (area.ownerHandle === null) return;
    aimSelfCentered(scratch, input);
  }

  fireInstance(instance, def, scratch);
  emitAbilityFired(sim, scratch, instance, def);
  // `R-5.3`: "since its last fire", anchored after the fire from the instance's
  // own (level-scaled) cadence, scaled by the run's `R-20.4` keys.
  startScaledCooldown(sim, instance, def);
}

/** Scratch for `sinCosOf`, written and read inside one call (`R-16.6`'s platform-safe set). */
const trig: SinCos = { sin: 0, cos: 0 };

/** `AbilityFired.slotIndex` for a cast from outside the active slots. */
const NOT_AN_ACTIVE_SLOT = 0xff;

/**
 * The cast cue: `AbilityFired` names the skill, its slot, the caster, the muzzle and the
 * target the aim chose (`0` for none). Presentation reads it for the skill's cast effects
 * (`22`); no system reads it back.
 */
function emitAbilityFired(
  sim: Sim,
  scratch: FireScratch,
  instance: AbilityInstance,
  def: AbilityDef,
): void {
  const area = scratch.area;
  sim.events.emit({
    kind: "AbilityFired",
    tick: sim.world.tick,
    ownerHandle: area.ownerHandle!,
    abilityId: def.id as AbilityDefId,
    // The contract's `slotIndex` is a u8: the ultimate and passive slots are not active slots.
    slotIndex: instance.slotIndex < 0 ? NOT_AN_ACTIVE_SLOT : instance.slotIndex,
    targetHandle: area.targetHandle ?? (0 as EntityHandle),
    origin: { x: area.originX, y: area.originY, z: area.originZ },
    maxed: instance.level >= instance.levelMax,
  });
}

/**
 * `R-20.4` — anchor `instance`'s cooldown after a fire: the basic attack's interval is
 * divided by `1 + ΣbasicAttackSpeedPct` and floored; a `cooldown` ability's and the
 * ultimate's cooldown is multiplied by `1 − ΣskillCooldownPct`; any other cadence is the
 * record's own.
 */
function startScaledCooldown(sim: Sim, instance: AbilityInstance, def: AbilityDef): void {
  const run = sim.world.progression;
  // `R-22.16`: a tree tuning's `cooldownMult` shortens any ability's cadence after the class
  // keys and their floor (`R-20.4`), so it is not floored again.
  const tuned = tuningCooldownMult(run.tunings, def.id);
  if (sim.world.playerClass?.basicAttackId === def.id) {
    instance.startCooldown(
      runBasicAttackIntervalFactor(run),
      BASIC_ATTACK_INTERVAL_FLOOR_TICKS,
      tuned,
    );
  } else if (TRIGGER_USES_SKILL_COOLDOWN[def.trigger]) {
    instance.startCooldown(runSkillCooldownFactor(run) * tuned);
  } else {
    instance.startCooldown(tuned);
  }
}

/** Aim the scratch at the caster's own aim direction, with no target. */
function aimSelfCentered(scratch: FireScratch, input: InputFrame): void {
  const area = scratch.area;
  const emission = scratch.emission;
  area.targetHandle = null;
  sinCosOf(input.aimYaw, trig);
  area.aimX = trig.sin;
  area.aimZ = trig.cos;
  emission.ownerHandle = area.ownerHandle!;
  emission.originX = area.originX;
  emission.originY = area.originY;
  emission.originZ = area.originZ;
  emission.aimRad = atan2Of(area.aimZ, area.aimX);
  emission.homingTarget = null;
}

/**
 * `R-5.15`/`R-5.17` — cast the ultimate on the latched `ULTIMATE` rising edge when
 * its cooldown is ready, the phase does not block it and the caster is not frozen.
 * The cooldown then restarts and `UltimateUsed` is emitted.
 */
function castUltimate(
  sim: Sim,
  scratch: FireScratch,
  ultimate: AbilityInstance,
  input: InputFrame,
): void {
  if (ultimate.cooldownRemainingTicks !== 0) return;
  if (!isUltimateUsable(ultimate, sim.world.run.phase, casterIsFrozen(sim))) return;
  const def = ABILITY_BY_ID.get(ultimate.defId);
  if (def === undefined) return;
  const area = scratch.area;
  if (area.ownerHandle === null) return;

  resolveAbilityStats(
    def,
    ultimate.level,
    sim.world.progression.tunings,
    reachOf(sim),
    scratch.stats,
  );
  scratch.context.stats = scratch.stats;
  const progression = sim.world.progression;
  area.originX = progression.playerX;
  area.originY = progression.playerY;
  area.originZ = progression.playerZ;
  aimSelfCentered(scratch, input);

  fireInstance(ultimate, def, scratch);
  emitAbilityFired(sim, scratch, ultimate, def);
  startScaledCooldown(sim, ultimate, def);
  sim.events.emit({
    kind: "UltimateUsed",
    tick: sim.world.tick,
    ownerHandle: area.ownerHandle,
    abilityId: def.id as AbilityDefId,
  });
}

/**
 * `R-5.15`/`R-8.6`: the statuses that stop a caster casting, as a keyed table over
 * the status union (a new member is a compile error until it answers).
 */
const BLOCKS_CASTING: Readonly<Record<EffectKind, boolean>> = {
  Burn: false,
  Slow: false,
  Shock: false,
  Poison: false,
  Freeze: true,
  Vulnerability: false,
};

/**
 * `R-8.9`: whether the movement system marked the caster stunned this tick (the
 * `CONTROLLER_STUNNED` bit of its `Player` row's `controllerState`).
 */
function casterIsStunned(sim: Sim): boolean {
  const caster = casterHandleFor(sim);
  if (caster === null) return false;
  const players = sim.world.stores.byName.get("Player") as PlayerStore | undefined;
  const state = players?.getField(idx(caster), "controllerState") ?? 0;
  return (state & CONTROLLER_STUNNED) !== 0;
}

/** `R-5.15`/`R-8.6`: a frozen caster cannot cast. */
function casterIsFrozen(sim: Sim): boolean {
  const caster = casterHandleFor(sim);
  if (caster === null) return false;
  const container = statusStoreFor(sim.world).peek(caster);
  if (container === undefined) return false;
  for (let i = 0; i < container.instances.length; i += 1) {
    if (BLOCKS_CASTING[container.instances[i]!.kind]) return true;
  }
  return false;
}

/**
 * `R-5.3`'s "a valid target exists". A strategy that writes the `Target` row is
 * ready when the slot has a handle (`R-5.6`); `self_centered` has no handle, so it
 * is ready while a hostile unit's capsule is within the ability's reach of the
 * caster.
 */
function hasReadyTarget(sim: Sim, instance: AbilityInstance, scratch: FireScratch): boolean {
  const def = ABILITY_BY_ID.get(instance.defId);
  if (def === undefined) return false;
  if (strategyUsesTargetRow(def.targetStrategy)) return slotHasTarget(sim, instance.slotIndex);
  const progression = sim.world.progression;
  resolveAbilityStats(
    def,
    instance.level,
    sim.world.progression.tunings,
    reachOf(sim),
    requestStats,
  );
  const reach =
    (requestStats.radiusM > requestStats.range ? requestStats.radiusM : requestStats.range) +
    RANGE_EPSILON_M;
  const list = scratch.area.hostiles;
  gatherHostiles(sim, progression.playerX, progression.playerZ, reach, list);
  for (let i = 0; i < list.count; i += 1) {
    const hit = list.items[i]!;
    const dx = hit.x - progression.playerX;
    const dz = hit.z - progression.playerZ;
    const limit = reach + hit.radius;
    if (dx * dx + dz * dz <= limit * limit) return true;
  }
  return false;
}

/**
 * `R-5.6` — enqueue one targeting request per active instance that resolves
 * through the `Target` row, filling the `sim.targetRequests` channel
 * `TargetingSystem` (order 600) drains. The request objects are preallocated per
 * world and rewritten in place, so a tick allocates none (`AGENTS.md` §4). A
 * `self_centered` instance has no target id and a `manual` ultimate is
 * caller-driven, so neither requests. `directional` reads the caster's aim.
 */
function enqueueTargetRequests(sim: Sim, slots: AbilitySlots, input: InputFrame): void {
  let pool = requestPoolByWorld.get(sim.world);
  if (pool === undefined) {
    pool = [];
    for (let i = 0; i < slots.active.length; i += 1) {
      pool.push({
        requesterIndex: i,
        origin: { x: 0, y: 0, z: 0 },
        rangeM: 0,
        targetFilter: "enemy",
        requireLineOfSight: false,
        strategy: "nearest",
        aimDir: { x: 0, y: 0, z: 0 },
      });
    }
    requestPoolByWorld.set(sim.world, pool);
  }
  const requests = sim.targetRequests;
  const progression = sim.world.progression;
  sinCosOf(input.aimYaw, trig);
  const aimX = trig.sin;
  const aimZ = trig.cos;
  const active = slots.active;
  for (let i = 0; i < active.length; i += 1) {
    const instance = active[i];
    if (instance === null || instance === undefined) continue;
    if (!instance.firesAutomatically) continue;
    const def = ABILITY_BY_ID.get(instance.defId);
    if (def === undefined) continue;
    if (!strategyUsesTargetRow(def.targetStrategy)) continue;
    const request = pool[instance.slotIndex];
    if (request === undefined) continue;
    request.requesterIndex = instance.slotIndex;
    request.origin.x = progression.playerX;
    request.origin.y = progression.playerY;
    request.origin.z = progression.playerZ;
    // `R-5.7`: the service adds `RANGE_EPSILON_M` itself. The range is level-scaled.
    resolveAbilityStats(
      def,
      instance.level,
      sim.world.progression.tunings,
      reachOf(sim),
      requestStats,
    );
    request.rangeM = requestStats.range;
    request.targetFilter = def.targetFilter;
    request.requireLineOfSight = def.requireLineOfSight;
    request.strategy = def.targetStrategy;
    request.aimDir.x = aimX;
    request.aimDir.z = aimZ;
    requests.push(request);
  }
}
