/**
 * `sim/combat/status` — the status-effect container: apply, stacking, tick and
 * expire (`03-combat.md` §9, `10-modules.md` §3.2's `sim/combat/status` row,
 * §8 R3; task 24, `R-8.1`–`R-8.11`).
 *
 * **What this module owns.** One `StatusContainer` per entity holds at most
 * `STATUS_MAX_INSTANCES = 12` live instances across all kinds (`R-8.1`) in a
 * plain, creation-ordered array. It resolves each application through the
 * effect dispatch table (`status-effects/registry`) and never compares a `kind`
 * itself — the `R-8.4` stacking rule for a kind is that kind's `stackInto`
 * (`10` §9 NS-1). It ticks periodic kinds (`R-8.5`) and expires instances after
 * damage (`R-8.1`, `R-8.2`), and it carries the Freeze-Immunity flag (`R-8.6`,
 * "a flag, not a status instance").
 *
 * **Determinism (`AGENTS.md` §4, `R-16.4`).** Instances live in an array, not a
 * `Map`/`Set`, and the `id` is a monotonic creation ordinal (`R-8.1`'s ordering
 * key). Every traversal is index order, so no key-order dependence exists. Tick
 * and expiry walk the array in place and allocate nothing on the hot path
 * (requirement 7): expiry compacts in place rather than `filter`ing.
 *
 * **Eligibility (`R-8.2`, `R-8.11`).** The caller decides whether an entity is
 * `DYING`/invulnerable and whether an instance is capped to zero; both checks
 * happen *before* `applyStatus`, so an ineligible application never reaches the
 * container. `applyStatus` therefore assumes an eligible application and performs
 * no such check (`AGENTS.md` §4: "the sim assumes valid input").
 */

import type { Element } from "@/core/content-enums";
import type { EntityHandle } from "@/core/ids";
import { secondsToTicks } from "@/core/time";
import type { EffectKind } from "@/content/keys";
import {
  STATUS_MAX_INSTANCES,
  type StatusApplyArgs,
  type StatusExpireArgs,
  type StatusInstance,
  type StatusStackArgs,
  type StatusTickArgs,
} from "./status-effects/def";
import { statusEffectDef } from "./status-effects/registry";

export { STATUS_MAX_INSTANCES } from "./status-effects/def";
export type { StatusInstance } from "./status-effects/def";

/** `R-8.6` — `FREEZE_IMMUNITY_S = 3.0` s; the `R-8.6` flag's duration. */
export const FREEZE_IMMUNITY_TICKS = secondsToTicks(3.0);

/** The source data that forms an application (`R-8.1`, `R-8.5`). */
export interface StatusSource {
  /** Who applied it (`R-8.1`); `null` for a source-less application. */
  readonly sourceHandle: EntityHandle | null;
  /** `S` of `R-8.5`: the post-mitigation damage of the applying instance. */
  readonly sourceDamage: number;
  /** The tick the application happens on. */
  readonly nowTick: number;
  /**
   * The element an elementless kind inherits; a kind with its own
   * `StatusEffectDef.element` uses that instead (`R-8.3`).
   */
  readonly element: Element;
  /** Slow's magnitude (`R-8.3`/`R-8.8`); ignored by every non-Slow kind. */
  readonly magnitude?: number;
}

/**
 * The context the container hands to effect hooks. The system supplies the two
 * world-facing callbacks (its spatial-hash query and its damage queue), keeping
 * this module free of any world/queue import.
 */
export interface StatusWorldHooks {
  /** Nearest enemy to `targetHandle` within `range` metres, else `null` (`R-8.3`). */
  readonly nearestEnemyWithin: (targetHandle: EntityHandle, range: number) => EntityHandle | null;
  /** Queue a damage instance against `target` (the system's damage path, `R-8.5`). */
  readonly dealDamageTo: (
    target: EntityHandle,
    amount: number,
    element: Element,
    bypassShield: boolean,
  ) => void;
}

/**
 * One entity's live status container (`R-8.1`). Construct one per entity; it
 * retains no world reference.
 */
export class StatusContainer {
  /** Live instances, creation-ordered (the `R-8.1` ordering key). */
  readonly instances: StatusInstance[] = [];
  private nextId = 0;
  /** `R-8.6`: the tick the Freeze-Immunity flag clears; `-1` when not immune. */
  private freezeImmunityUntil = -1;

  /** The monotonic creation ordinal the next instance receives (`R-8.1`). */
  get instanceCount(): number {
    return this.nextId;
  }

  /** Whether the Freeze-Immunity flag is set at `nowTick` (`R-8.6`). */
  isFreezeImmune(nowTick: number): boolean {
    return nowTick < this.freezeImmunityUntil;
  }

  /**
   * Grant the Freeze-Immunity flag for `FREEZE_IMMUNITY_TICKS` from `nowTick`
   * (`R-8.6`). Called by the Freeze module's `onExpire`.
   */
  grantFreezeImmunity(nowTick: number): void {
    this.freezeImmunityUntil = nowTick + FREEZE_IMMUNITY_TICKS;
  }

  /** The number of live instances of `kind` (a deterministic linear count). */
  countOf(kind: EffectKind): number {
    let count = 0;
    for (let i = 0; i < this.instances.length; i += 1) {
      if (this.instances[i]!.kind === kind) count += 1;
    }
    return count;
  }

  /**
   * Apply one status (`R-8.4`). The `R-8.2`/`R-8.11` eligibility check is the
   * caller's, so this resolves the application's kind through the dispatch table
   * and hands the kind's existing instances to its `stackInto`. A `stackInto`
   * that answers with `applyAs` (Freeze → Slow, `R-8.6`) recurses once into this
   * method for the substitute kind; the registry has no cycles.
   */
  applyStatus(kind: EffectKind, source: StatusSource, hooks?: StatusWorldHooks): void {
    const def = statusEffectDef(kind);
    const incoming = this.formInstance(kind, source);

    const existing = this.instancesOf(kind);
    const args: StatusStackArgs = {
      existing,
      incoming,
      freezeImmune: this.isFreezeImmune(source.nowTick),
      nowTick: source.nowTick,
      applyAs: (other: EffectKind): void => {
        this.applyStatus(other, source, hooks);
      },
    };
    def.stackInto(args);
    // `stackInto` mutates `existing` by push/splice; reconcile the container so
    // the kind's instances become exactly `existing`, and the array stays in
    // ascending creation order (`R-8.1`) across all kinds.
    this.reconcileKind(kind, existing);

    this.enforceContainerCap();
    if (def.onApply !== undefined && this.instances.includes(incoming)) {
      def.onApply(this.applyArgs(incoming, source.nowTick, hooks));
    }
  }

  /**
   * Tick every live periodic instance due at `nowTick`, in ascending creation
   * order (`R-8.5`, `R-8.2`). Allocates nothing: it walks the instance array and
   * calls the kind's `onTick`, which is a no-op for non-periodic kinds.
   */
  tick(nowTick: number, hooks: StatusWorldHooks): void {
    for (let i = 0; i < this.instances.length; i += 1) {
      const instance = this.instances[i]!;
      const def = statusEffectDef(instance.kind);
      if (def.tickIntervalTicks === null) continue;
      if (instance.nextTickAt > nowTick) continue;
      const tickDamage = def.tickFraction * instance.sourceDamage;
      def.onTick?.(this.tickArgs(instance, nowTick, tickDamage, hooks));
      instance.nextTickAt = nowTick + def.tickIntervalTicks;
    }
  }

  /**
   * Decrement every instance's duration by one tick and expire those whose
   * `remainingTicks` reached zero, in ascending creation order (`R-8.1`),
   * calling each kind's `onExpire` (Freeze grants immunity, `R-8.6`). Compacts
   * the array in place — no allocation on the hot path.
   */
  advanceAndExpire(nowTick: number, onExpire: (instance: StatusInstance) => void): void {
    let write = 0;
    for (let read = 0; read < this.instances.length; read += 1) {
      const instance = this.instances[read]!;
      instance.remainingTicks -= 1;
      if (instance.remainingTicks > 0) {
        this.instances[write] = instance;
        write += 1;
        continue;
      }
      const def = statusEffectDef(instance.kind);
      def.onExpire?.(this.expireArgs(instance, nowTick));
      onExpire(instance);
    }
    this.instances.length = write;
  }

  /** The gross damage one periodic tick of `instance` deals (`R-8.5`). */
  private formInstance(kind: EffectKind, source: StatusSource): StatusInstance {
    const def = statusEffectDef(kind);
    const instance: StatusInstance = {
      id: this.nextId,
      kind,
      stacks: 1,
      sourceHandle: source.sourceHandle,
      sourceDamage: source.sourceDamage,
      element: def.element ?? source.element,
      remainingTicks: def.baseDurationTicks,
      nextTickAt: def.tickIntervalTicks === null ? -1 : source.nowTick + def.tickIntervalTicks,
      magnitude: source.magnitude ?? def.defaultMagnitude,
    };
    this.nextId += 1;
    return instance;
  }

  /** A copy of the live instances of `kind`, in creation order (`R-8.1`). */
  private instancesOf(kind: EffectKind): StatusInstance[] {
    const out: StatusInstance[] = [];
    for (let i = 0; i < this.instances.length; i += 1) {
      if (this.instances[i]!.kind === kind) out.push(this.instances[i]!);
    }
    return out;
  }

  /**
   * Replace the container's instances of `kind` with `next` (the array
   * `stackInto` mutated) and restore ascending-`id` order (`R-8.1`). All `id`s
   * are unique, so the ordered merge is total and stable.
   */
  private reconcileKind(kind: EffectKind, next: readonly StatusInstance[]): void {
    const others: StatusInstance[] = [];
    for (let i = 0; i < this.instances.length; i += 1) {
      const instance = this.instances[i]!;
      if (instance.kind !== kind) others.push(instance);
    }
    const merged: StatusInstance[] = [];
    let a = 0;
    let b = 0;
    while (a < others.length || b < next.length) {
      if (b >= next.length || (a < others.length && others[a]!.id < next[b]!.id)) {
        merged.push(others[a]!);
        a += 1;
      } else {
        merged.push(next[b]!);
        b += 1;
      }
    }
    this.instances.length = 0;
    this.instances.push(...merged);
  }

  /** Enforce `R-8.1`'s 12-instance cap by dropping the lowest `id` (`R-8.1`). */
  private enforceContainerCap(): void {
    while (this.instances.length > STATUS_MAX_INSTANCES) {
      let oldestIdx = 0;
      for (let i = 1; i < this.instances.length; i += 1) {
        if (this.instances[i]!.id < this.instances[oldestIdx]!.id) oldestIdx = i;
      }
      this.instances.splice(oldestIdx, 1);
    }
  }

  private applyArgs(
    instance: StatusInstance,
    nowTick: number,
    hooks: StatusWorldHooks | undefined,
  ): StatusApplyArgs {
    return {
      instance,
      targetHandle: instance.sourceHandle ?? (0 as EntityHandle),
      nowTick,
      nearestEnemyWithin: hooks?.nearestEnemyWithin ?? (() => null),
      dealDamageTo: hooks?.dealDamageTo ?? (() => undefined),
    };
  }

  private tickArgs(
    instance: StatusInstance,
    nowTick: number,
    tickDamage: number,
    hooks: StatusWorldHooks,
  ): StatusTickArgs {
    return {
      instance,
      targetHandle: instance.sourceHandle ?? (0 as EntityHandle),
      nowTick,
      tickDamage,
      dealDamage: (damage: number, element: Element, bypassShield: boolean): void => {
        hooks.dealDamageTo(
          instance.sourceHandle ?? (0 as EntityHandle),
          damage,
          element,
          bypassShield,
        );
      },
    };
  }

  private expireArgs(instance: StatusInstance, nowTick: number): StatusExpireArgs {
    return {
      instance,
      targetHandle: instance.sourceHandle ?? (0 as EntityHandle),
      nowTick,
      onFreezeExpired: (): void => this.grantFreezeImmunity(nowTick),
    };
  }
}

/** `R-8.5`: the gross periodic damage of `instance` (a comment for readability). */

/**
 * The movement-speed multiplier a container imposes (`R-8.3`, `R-8.8`): the
 * strongest live Slow magnitude wins, `1 − slowMagnitude`. Only Slow instances
 * carry a non-zero `magnitude` (every other kind sets it to `0`), so the maximum
 * over all instances is the strongest Slow magnitude without a kind branch.
 */
export function slowMagnitude(container: StatusContainer): number {
  let magnitude = 0;
  for (let i = 0; i < container.instances.length; i += 1) {
    const value = container.instances[i]!.magnitude;
    if (value > magnitude) magnitude = value;
  }
  return magnitude;
}
