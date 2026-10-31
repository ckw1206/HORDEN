/**
 * `sim/combat/triggers` — the on-hit / on-kill dispatch and the `R-5.14`
 * ordering (`03-combat.md` §11, `10-modules.md` §3.2's `sim/combat/triggers`
 * row; task 33).
 *
 * `R-5.14`, verbatim: *"After every damage instance the pipeline emits, strictly
 * in this order: 1. `DamageDealt` (fires defender on-damaged triggers,
 * vulnerability consumption where applicable), 2. **attacker** on-hit triggers,
 * 3. status-effect applications, 4. if the defender reached 0 HP: `EntityDied`
 * → **attacker** on-kill triggers, then defender on-death effects …, then
 * reward drops (R-9.3)."*
 *
 * **One place owns the order.** `runTriggerOrder` executes the whole sequence —
 * it does not delegate "the rest" anywhere, so no caller can reorder it. `03`
 * §11 repeats the same sub-order as a dispatch table; this module implements it
 * and does not derive a second one.
 *
 * **Queue-not-recurse (`R-18.6`).** A handler may only **enqueue** follow-up
 * damage onto the next-tick queue; it never resolves damage inside the current
 * instance. This module does not itself enqueue — the context hooks it calls
 * (`applyStatuses`, `grantDrops`) are the seams the `DamageSystem` supplies, and
 * the ones that deal damage write to the next-tick queue. A handler that tries
 * to run `runPipeline` inline is a caller defect, not a mechanism here.
 *
 * **Determinism (`AGENTS.md` §4, `R-16.4`).** Registrations live per owner in a
 * plain array in **ascending registration id** (insertion order), and every
 * dispatch is an index-order walk. No `Map`/`Set` order decides a result.
 *
 * **M3 seam.** Which statuses an instance applies, and what a death drop table
 * contains, are content `sim/abilities` owns. This module implements the
 * **order and the dispatch**; the content-dependent work arrives through the
 * `TriggerOrderContext` hooks, so the ordering is complete here and M3 fills the
 * hooks. Step 3 (status application) is therefore *ordered* here and *populated*
 * when ability content lands — it is not skipped.
 */

import type { EntityHandle } from "@/core/ids";
import type { DamageInstance } from "./damage-instance";

/** The trigger kinds of `03` §11 (`on_overkill` shares the `on_hit` boundary). */
export type TriggerKind = "on_hit" | "on_kill" | "on_damaged" | "on_overkill" | "on_death";

/**
 * A handler registration (`03` §11's `TriggerRegistration`). `ownerSourceId` is
 * the content record that owns it (diagnostic identity); `effectRef` names the
 * data-driven effect to run. The executable handler is supplied alongside.
 */
export interface TriggerRegistration {
  readonly kind: TriggerKind;
  readonly ownerSourceId: string;
  readonly effectRef: string;
}

/** The callback a registration runs when dispatched. */
export type TriggerHandler = (instance: DamageInstance) => void;

interface Entry {
  readonly registration: TriggerRegistration;
  readonly handler: TriggerHandler;
}

/**
 * Per-owner trigger registrations (`03` §11: registrations live on the owning
 * entity — the **attacker** for on-hit/on-kill, the **defender** for
 * on-damaged/on-death/on-overkill). Handlers within a kind dispatch in ascending
 * registration id.
 */
export class TriggerBus {
  /** Insertion-ordered entries per entity, keyed by handle. */
  private readonly byOwner = new Map<EntityHandle, Entry[]>();

  /**
   * Register `handler` on `owner` for `registration.kind`. Entries append in
   * insertion order, which is the ascending registration id `03` §11 fixes.
   */
  register(owner: EntityHandle, registration: TriggerRegistration, handler: TriggerHandler): void {
    let entries = this.byOwner.get(owner);
    if (entries === undefined) {
      entries = [];
      this.byOwner.set(owner, entries);
    }
    entries.push({ registration, handler });
  }

  /** Whether `owner` has any registration at all. */
  hasOwner(owner: EntityHandle): boolean {
    const entries = this.byOwner.get(owner);
    return entries !== undefined && entries.length > 0;
  }

  /**
   * Fire every handler of `kind` registered on `owner`, in ascending
   * registration id. A kind with no handler is a no-op — a system never invents
   * a trigger that was not registered.
   */
  fire(kind: TriggerKind, owner: EntityHandle, instance: DamageInstance): void {
    const entries = this.byOwner.get(owner);
    if (entries === undefined) return;
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i]!;
      if (entry.registration.kind === kind) entry.handler(instance);
    }
  }

  /** Drop an owner's registrations (on despawn or upgrade removal). */
  clear(owner: EntityHandle): void {
    this.byOwner.delete(owner);
  }

  /** Drop every registration (per-run reset). */
  clearAll(): void {
    this.byOwner.clear();
  }
}

/**
 * The world-facing seams `runTriggerOrder` calls, in the order it calls them.
 * Steps that depend on M3 content (which statuses, which drop table) arrive
 * through these; the two system-facing callbacks (`emitDamageDealt`,
 * `emitEntityDied`) are what publishes the events `R-5.14`/`R-6.12` name.
 */
export interface TriggerOrderContext {
  /** The trigger registrations. */
  readonly bus: TriggerBus;
  /** The attacker; `null` for a hazard instance (`R-2.6`), skipping step 2. */
  readonly attackerHandle: EntityHandle | null;
  /** The entity that took the instance. */
  readonly defenderHandle: EntityHandle;
  /**
   * Whether **this** instance is the one that first brought the defender to
   * `0` HP (`R-7.6` observes it once). Only then does step 4 run.
   */
  defenderReachedZero: boolean;
  /** Step 1: publish `DamageDealt` (`R-6.12`). */
  emitDamageDealt(instance: DamageInstance): void;
  /** Step 3: apply the instance's status-effect applications. */
  applyStatuses(instance: DamageInstance): void;
  /** Step 4: publish `EntityDied` (`R-7.6`). */
  emitEntityDied(instance: DamageInstance): void;
  /** Step 4: reward drops (`R-9.3`) — enqueued, never resolved inline. */
  grantDrops(instance: DamageInstance): void;
}

/**
 * Run `R-5.14`'s ordering for one resolved instance, exactly as written. The
 * death group (step 4) runs only when `defenderReachedZero` is true for **this**
 * instance, so a second lethal hit on an already-dying defender fires nothing.
 */
export function runTriggerOrder(instance: DamageInstance, ctx: TriggerOrderContext): void {
  // 1. DamageDealt (fires defender on-damaged triggers).
  ctx.emitDamageDealt(instance);
  ctx.bus.fire("on_damaged", ctx.defenderHandle, instance);

  // 2. attacker on-hit triggers (and on-overkill at the same boundary, R-6.9).
  if (ctx.attackerHandle !== null) {
    ctx.bus.fire("on_hit", ctx.attackerHandle, instance);
    if (instance.overkill > 0) ctx.bus.fire("on_overkill", ctx.attackerHandle, instance);
  }

  // 3. status-effect applications.
  ctx.applyStatuses(instance);

  // 4. death group, only if this instance reached 0 HP.
  if (ctx.defenderReachedZero) {
    ctx.emitEntityDied(instance);
    if (ctx.attackerHandle !== null) ctx.bus.fire("on_kill", ctx.attackerHandle, instance);
    ctx.bus.fire("on_death", ctx.defenderHandle, instance);
    ctx.grantDrops(instance);
  }
}
