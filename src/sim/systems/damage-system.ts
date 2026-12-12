/**
 * `sim/systems/damage-system` — the registered `DamageSystem` (`02` §5.3 row 10;
 * `10-modules.md` §3.1's `sim/systems`).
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

import { downCoopPlayer } from "./coop-down";
import type { Sim } from "../bootstrap";
import type { EntityHandle } from "@/core/ids";
import { idx } from "@/core/ecs";
import {
  ENEMY_FACTION_HOSTILE,
  TriggerBus,
  absorbShield,
  enemyArmorDR,
  enemyResistance,
  grantShield,
  enterDying,
  isActive,
  isInvulnerable,
  rollEvasion,
  runPipeline,
  runTriggerOrder,
  selectShockArcTarget,
  shouldEnterDying,
} from "../combat";
import type { DamageInstance, StatusWorldHooks, TriggerOrderContext } from "../combat";
import { createCandidateBuffer } from "../spatial";
import { applyAbilityStatuses, applyStatusRecords } from "../abilities/status-application";
import {
  arrowAttributeActingOn,
  arrowAttributeStatuses,
  arrowAttributeTuning,
} from "../abilities/arrow-attribute";
import { arrowAttributeById } from "@/content/arrow-attributes";
import type { StatusApplicationContext } from "../abilities/status-application";
import { abilityStatusChanceBonus } from "./ability-damage";
import { spreadContagion } from "./status-contagion";
import { ABILITY_DEFS, abilityDefsById, type AbilityDef } from "@/content/abilities";
import { burstOnEliteDeath, enemyCodeOf, staggerEnemyOnHit } from "../ai/enemy-hit-effects";
import { healthStoreFor } from "./health-system";
import { applyStatusToEntity, queueStatusDamage, statusStoreFor } from "./status-effect-system";
import { healPlayer, playerHandleOf } from "../player";
import {
  fireGrantedTriggers,
  grantedShieldCap,
  runDamageReduction,
  runEvadeChance,
  runHealingEffectiveness,
  type TriggerRuntime,
} from "../progression";
import { phaseMask, type SystemDef } from "./system-def";
// The boss bridge. `bossStoreFor` resolves the live
// encounter for a target handle; `applyBossDamagePolicy`/`recordBossDamage` are
// the sanctioned `R-12.10`/`R-8.11`/`R-12.2` writes that make `gateBossDefeated`
// reachable. Imported from the declaring modules rather than the `@/sim/boss`
// barrel, following the discipline `boss-materialisation.ts` records: the barrel
// is the subsystem's entrypoint for its *consumers*, and this system is reached
// from `sim/bootstrap`, which the barrel transitively reaches back.
//
// **Measured:** `pnpm run depcruise` reports no violation for either direct
// import (302 modules, 1204 dependencies) — `boss-system`'s `Sim` import is
// `import type` and erases, so no runtime edge closes. These direct imports are
// kept because they are the narrower read, not because the barrel is broken.
import { bossStoreFor } from "../boss/boss-system";
import type { BossEncounter } from "../boss/boss-encounter";
import { applyBossDamagePolicy, recordBossDamage } from "../boss/boss-target-damage";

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

/** The `Transform` read the arc performs: the shocked entity's ground position. */
interface ArcPositionView {
  xzOf(index: number, out: { x: number; z: number }): boolean;
}

/** The `Enemy` read the arc performs: the candidate's faction column. */
interface ArcFactionView {
  factionOf(index: number): number | undefined;
}

/**
 * Per-world on-apply hooks (`R-8.3`'s Shock arc). Built once per world and
 * reused for every application, so an arc allocates no closure, query buffer or
 * hook object. A `WeakMap` keyed by world holds only these callbacks; it is never
 * iterated and carries no hashed state (`AGENTS.md` §4).
 */
const statusWorldHooks = new WeakMap<object, StatusWorldHooks>();

/** The `R-8.3` on-apply hooks for `sim`, creating them on first use. */
function statusWorldHooksFor(sim: Sim): StatusWorldHooks {
  const { world } = sim;
  let hooks = statusWorldHooks.get(world);
  if (hooks !== undefined) return hooks;
  const buffer = createCandidateBuffer();
  const at = { x: 0, z: 0 };
  const health = healthStoreFor(world);
  // `R-8.3`'s "enemy": a live, non-DYING, non-invulnerable entity on the hostile
  // faction (`02` §4.4's `Enemy.faction`), the same set the `R-5.6` "enemy"
  // filter selects.
  const isArcEligible = (handle: EntityHandle): boolean => {
    if (!world.handles.isAlive(handle)) return false;
    const record = health.peek(handle);
    if (record !== undefined && !isActive(record, world.tick)) return false;
    const enemy = world.stores.byName.get("Enemy") as ArcFactionView | undefined;
    return enemy?.factionOf(idx(handle)) === ENEMY_FACTION_HOSTILE;
  };
  hooks = {
    nearestEnemyWithin: (shocked, range) => {
      const transform = world.stores.byName.get("Transform") as ArcPositionView | undefined;
      if (transform === undefined || !transform.xzOf(idx(shocked), at)) {
        return null;
      }
      return selectShockArcTarget(
        world.spatialHash,
        buffer,
        at.x,
        at.z,
        range,
        shocked,
        isArcEligible,
      );
    },
    // The arc is status damage (`R-8.3`, `R-8.2`): no attacker pools, no crit,
    // enqueued during the drain and resolved on the next tick (`R-18.6`).
    dealDamageTo: (target, amount, element, bypassShield) =>
      queueStatusDamage(world, target, amount, element, bypassShield),
  };
  statusWorldHooks.set(world, hooks);
  return hooks;
}

/**
 * The `R-5.14` step-3 context for `sim`: the ability lookup and the status sink.
 * The sink resolves the defender's eligibility flags and writes through
 * `applyStatusToEntity`, the one place the R-8 gate and the `StatusApplied`
 * emit live.
 */
export function statusApplicationContext(sim: Sim): StatusApplicationContext {
  let ctx = statusApplicationContexts.get(sim);
  if (ctx === undefined) {
    ctx = {
      lookup: (defId: string): AbilityDef | undefined => ABILITY_BY_ID.get(defId),
      rng: sim.world.rng.STREAM_COMBAT,
      nowTick: sim.world.tick,
      chanceBonus: (defId: string, statusIndex: number): number =>
        abilityStatusChanceBonus(sim, defId, statusIndex),
      applyStatus: (
        target: DamageInstance["targetHandle"],
        kind: Parameters<typeof applyStatusToEntity>[2],
        source: Parameters<typeof applyStatusToEntity>[3],
      ) => {
        const record = healthStoreFor(sim.world).peek(target);
        const invulnerable = record !== undefined && isInvulnerable(record, sim.world.tick);
        applyStatusToEntity(
          sim,
          target,
          kind,
          source,
          { alive: true, invulnerable, cappedToZero: false },
          statusWorldHooksFor(sim),
        );
      },
    };
    statusApplicationContexts.set(sim, ctx);
  }
  ctx.nowTick = sim.world.tick;
  return ctx;
}

/**
 * `R-21.14`, `R-21.15` — the active arrow attribute's statuses on a hit of the class's basic
 * attack, rolled after the ability's own (step 3 of `R-5.14`). `R-22.23`: the tree's
 * `statusChanceAdd` raises the first one.
 */
function applyArrowAttributeStatuses(
  sim: Sim,
  inst: DamageInstance,
  ctx: StatusApplicationContext,
): void {
  const world = sim.world;
  const attribute = arrowAttributeActingOn(
    world.progression.appliedCounts,
    world.playerClass,
    inst.abilityId,
  );
  if (attribute === null) return;
  applyStatusRecords(
    inst,
    arrowAttributeStatuses(attribute),
    attribute.id,
    attributeChanceBonusFor(sim),
    ctx,
    attribute.statusDamageMult ?? 1,
  );
}

/** The attribute chance bonus of `R-22.23`, one closure per sim so a hit allocates none. */
function attributeChanceBonusFor(sim: Sim): (attributeId: string, statusIndex: number) => number {
  let fn = attributeChanceBonuses.get(sim);
  if (fn === undefined) {
    fn = (attributeId, statusIndex) => {
      const attribute = arrowAttributeById(attributeId);
      return statusIndex !== 0 || attribute === undefined
        ? 0
        : arrowAttributeTuning(sim.world.progression.tunings, attribute, "statusChanceAdd");
    };
    attributeChanceBonuses.set(sim, fn);
  }
  return fn;
}

const attributeChanceBonuses = new WeakMap<Sim, (id: string, statusIndex: number) => number>();

/** One status context per sim, refreshed with the current tick on each call. */
const statusApplicationContexts = new WeakMap<
  Sim,
  { -readonly [K in keyof StatusApplicationContext]: StatusApplicationContext[K] }
>();

/** The reusable trigger runtime for one world and the instance it is firing for. */
interface GrantedTriggerRuntime extends TriggerRuntime {
  instance: DamageInstance | null;
}

const grantedTriggerRuntimes = new WeakMap<object, GrantedTriggerRuntime>();

/**
 * The `grantTrigger` runtime for `sim` (`04` §7.3, `R-5.14`): the world-facing
 * half of `sim/progression/granted-triggers`. Built once per world and pointed at
 * the instance being resolved, so a firing allocates no closure. A chance draws
 * from `STREAM_COMBAT`; a status goes through the same R-8 gate as an ability's.
 */
function grantedTriggerRuntimeFor(sim: Sim): GrantedTriggerRuntime {
  const { world } = sim;
  let runtime = grantedTriggerRuntimes.get(world);
  if (runtime !== undefined) return runtime;
  const created: GrantedTriggerRuntime = {
    instance: null,
    rollChance: (chance) => {
      if (chance >= 1) return true;
      if (chance <= 0) return false;
      return world.rng.STREAM_COMBAT.nextFloat() < chance;
    },
    applyStatus: (kind) => {
      const inst = created.instance;
      if (inst === null) return;
      statusApplicationContext(sim).applyStatus(inst.targetHandle, kind, {
        sourceHandle: inst.sourceHandle,
        sourceDamage: inst.finalDamage,
        nowTick: world.tick,
        element: inst.element,
      });
    },
    dealDamage: (baseDamage, element) => {
      const inst = created.instance;
      if (inst === null) return;
      queueStatusDamage(world, inst.targetHandle, baseDamage, element, false);
    },
    grantShield: (amount) => {
      const record = playerHealthRecord(sim);
      if (record === undefined) return;
      record.shieldMax = grantedShieldCap(world.progression);
      grantShield(record, amount);
    },
    heal: (amount) => {
      healPlayer(world, amount, runHealingEffectiveness(world.progression));
    },
  };
  grantedTriggerRuntimes.set(world, created);
  runtime = created;
  return runtime;
}

/** The player's `Health` row, or `undefined` before the player exists. */
function playerHealthRecord(sim: Sim) {
  const handle = playerHandleOf(sim.world);
  return handle === undefined ? undefined : healthStoreFor(sim.world).peek(handle);
}

/**
 * `R-5.14` step 2 — the attacker's `onHit` triggers for a resolved player hit on
 * an enemy. A status tick, a hazard or an enemy hit has no player attacker and
 * fires nothing.
 */
function fireOnHitTriggers(sim: Sim, instance: DamageInstance): void {
  const player = playerHandleOf(sim.world);
  if (player === undefined || instance.sourceHandle !== player) return;
  if (instance.targetHandle === player || instance.finalDamage <= 0) return;
  const runtime = grantedTriggerRuntimeFor(sim);
  runtime.instance = instance;
  fireGrantedTriggers(sim.world.progression, "onHit", runtime);
  runtime.instance = null;
}

/** `R-5.14` step 1 — the defender's `onDamaged` triggers, when the defender is the player. */
function fireOnDamagedTriggers(sim: Sim, instance: DamageInstance): void {
  const player = playerHandleOf(sim.world);
  if (player === undefined || instance.targetHandle !== player || instance.finalDamage <= 0) {
    return;
  }
  const runtime = grantedTriggerRuntimeFor(sim);
  runtime.instance = instance;
  fireGrantedTriggers(sim.world.progression, "onDamaged", runtime);
  runtime.instance = null;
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
    // `R-21.10`: the contagious statuses of last tick's deaths pass on before this tick's damage.
    spreadContagion(sim, statusApplicationContext(sim));
    // The boss bridge's two lookups, resolved once per tick rather than once per
    // instance. `bossStoreFor` throws when the world has no `Boss` store, which is
    // the same loud failure `bossEncountersFor` relies on — a world whose boss
    // state cannot be reached must not silently behave as "no boss is here".
    const bossStore = bossStoreFor(world);
    const statusStore = statusStoreFor(world);
    // R-21.5: the player's evade chance, read once per tick.
    const playerHandle = playerHandleOf(world);
    const evadeChance = runEvadeChance(world.progression);
    world.queues.damage.drain((instance) => {
      const record = store.peek(instance.targetHandle);
      // R-7.5: an invulnerable entity's instance is discarded before step 1 and
      // no events fire — so the pipeline never runs and no DamageDealt emits.
      if (record !== undefined && isInvulnerable(record, nowTick)) {
        instance.applied = true;
        instance.finalDamage = 0;
        return;
      }
      // R-21.5: an evaded enemy hit is discarded the same way, before step 1.
      if (
        instance.targetHandle === playerHandle &&
        rollEvasion(instance, evadeChance, world.rng.STREAM_COMBAT)
      ) {
        emitDamageEvaded(sim, instance);
        return;
      }

      // The boss bridge. A target with a live encounter is a boss,
      // and its damage policy is `R-12.10`'s cap plus the `R-8.11` phase lock —
      // both read off the FSM through `boss-damage-rules`, the seam's own module.
      // The policy is applied *before* the pipeline, so the pipeline's existing
      // `5c`/`5b` remain the only implementation of the cap and the amplifier
      // (`03` §2: no second damage path). A locked instance returns here, before
      // step 1, so it deals no damage and — per `R-7.5`/`R-8.11` — applies no
      // status either.
      // R-8.7: every defender's live Shock and Vulnerability stacks feed the
      // pipeline's `5b` amplifier. A boss's counts are then rewritten halved by
      // its policy (R-12.10); every other defender takes them as they are.
      const container = statusStore.peek(instance.targetHandle);
      const shock = container === undefined ? 0 : container.countOf("Shock");
      const vuln = container === undefined ? 0 : container.countOf("Vulnerability");
      instance.shockStacks = shock;
      instance.vulnStacks = vuln;
      const encounter: BossEncounter | undefined = bossStore.peek(instance.targetHandle);
      if (encounter !== undefined) {
        if (applyBossDamagePolicy(encounter, instance, shock, vuln)) {
          return;
        }
      }

      if (record !== undefined) {
        // Feed the pipeline the defender's live shield and health-before (R-7.3,
        // R-6.9) so its output matches the state this apply writes back.
        instance.shield = record.shield;
        instance.healthBefore = record.health;
      }
      // No event sink here: R-5.14 step 1 owns the DamageDealt publication, so
      // the pipeline only computes the output and the ordering emits it once.
      // `R-6.4`: an enemy's flat damage reduction (archetype plus elite modifier).
      const enemyCode = enemyCodeOf(world, instance.targetHandle);
      if (enemyCode !== undefined) {
        instance.defenderDR = enemyArmorDR(enemyCode);
        // `R-6.5`: the defender's resistance to this instance's one element (R-6.6).
        instance.defenderResistance = enemyResistance(enemyCode, instance.element);
      }
      // `R-6.4`: the player's flat damage reduction comes from its run modifiers.
      else if (instance.targetHandle === playerHandleOf(world)) {
        instance.defenderDR = runDamageReduction(world.progression);
      }
      // R-1.20: the challenge's enemy-damage factor applies to hits on the player only.
      runPipeline(
        instance,
        world.rng.STREAM_COMBAT,
        undefined,
        instance.targetHandle === playerHandle ? world.progression.challenge.enemyDamageMult : 1,
      );
      if (record !== undefined) applyDamageInstance(record, instance);
      // `R-11.11`: an ability hit (not a status tick) staggers an enemy whose
      // `poise` is below the immune threshold and the hit is at least
      // `STAGGER_MIN_HIT_FRAC` of its max health; the enemy that just died is skipped.
      if (
        enemyCode !== undefined &&
        instance.abilityId !== null &&
        instance.finalDamage > 0 &&
        !instance.friendlyFire &&
        record !== undefined &&
        record.health > 0
      ) {
        staggerEnemyOnHit(
          world,
          instance.targetHandle,
          enemyCode,
          instance.finalDamage,
          record.maxHealth,
        );
      }

      // The write that reaches `gateBossDefeated`. The value is the
      // pipeline's own `healthDamage` (step 6's `finalDamage − absorbed`, R-6.9),
      // so the FSM's HP and the health row move by the same amount on this tick.
      // That sentence only holds while BOTH writes happen.
      // `applyDamageInstance` above is gated on `record !== undefined`, so this
      // call must be gated the same way — an encounter whose bound handle carries
      // no `Health` row would otherwise advance `fsm.health` off a damage instance
      // that landed on nothing, and `gateBossDefeated` could open a gate whose boss
      // was never actually hurt. The guard costs one condition and makes the two
      // halves of the invariant symmetric.
      if (encounter !== undefined && record !== undefined) recordBossDamage(encounter, instance);

      const defenderReachedZero = record !== undefined && shouldEnterDying(record, nowTick);
      const ctx: TriggerOrderContext = {
        bus,
        attackerHandle: instance.sourceHandle,
        defenderHandle: instance.targetHandle,
        defenderReachedZero,
        emitDamageDealt: (inst) => {
          emitDamageDealt(sim, inst);
          fireOnDamagedTriggers(sim, inst);
        },
        // Step 3 (R-5.14, R-8): an ability's status applications are resolved
        // from its content record and applied here, in the rule's position
        // (`sim/abilities/status-application`).
        applyStatuses: (inst) => {
          fireOnHitTriggers(sim, inst);
          applyAbilityStatuses(inst, statusApplicationContext(sim));
          applyArrowAttributeStatuses(sim, inst, statusApplicationContext(sim));
        },
        emitEntityDied: (inst) => {
          // D-672: a co-op player with a teammate up is downed, not dead.
          if (record !== undefined && downCoopPlayer(sim, inst.targetHandle, record)) return;
          if (record !== undefined) enterDying(record, nowTick);
          emitEntityDied(sim, inst);
          // `R-11.3`: an elite modifier's on-death burst.
          if (enemyCode !== undefined) burstOnEliteDeath(world, inst.targetHandle, enemyCode);
        },
        // Seam (M3/M4 content, R-9.3): the drop table is content-owned.
        grantDrops: () => {},
      };
      if (!instance.friendlyFire) runTriggerOrder(instance, ctx);
    });
  },
};

/**
 * `R-6.12` — publish `DamageDealt` for a resolved instance with a source. An enemy
 * melee or detonation hit has no ability, so its `abilityId` is `null`; it still
 * publishes, so the player's hurt feedback and damage taken see it (`DECISIONS.md` D-599).
 */
function emitDamageDealt(sim: Sim, instance: DamageInstance): void {
  if (instance.sourceHandle === null) return;
  // The run's damage tallies are Σ of the published `DamageDealt.amount`
  // (`05` §6): against the player is damage taken, anything else damage dealt.
  const run = sim.world.progression;
  if (instance.targetHandle === playerHandleOf(sim.world)) run.damageTaken += instance.finalDamage;
  else run.damageDealt += instance.finalDamage;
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
 * `R-21.5` — publish `DamageEvaded` for an instance the player evaded, in place of
 * `DamageDealt`. An enemy melee or detonation hit has no ability, so its `abilityId` is
 * `null`; an instance with no source (which `rollEvasion` never evades) publishes nothing.
 */
function emitDamageEvaded(sim: Sim, instance: DamageInstance): void {
  if (instance.sourceHandle === null) return;
  sim.events.emit({
    kind: "DamageEvaded",
    tick: instance.tick,
    sourceHandle: instance.sourceHandle,
    targetHandle: instance.targetHandle,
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
