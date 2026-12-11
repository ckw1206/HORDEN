/**
 * `sim/combat/status` — the status-effect container: apply, stacking, tick and
 * expire (`03-combat.md` §9, `10-modules.md` §3.1's `sim/combat`,
 * §8 R3; `R-8.1`–`R-8.11`).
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
import { eliteFreezeImmunityTicks } from "@/sim/spawn/elite-freeze-immunity";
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

/** `R-8.9` — `STUN_BASE_DURATION_S = 0.6` s, in ticks (unscaled: enemies only). */
export const STUN_BASE_DURATION_TICKS = secondsToTicks(0.6);

/** `R-8.6` — `FREEZE_IMMUNITY_S = 3.0` s; the `R-8.6` flag's duration. */
export const FREEZE_IMMUNITY_TICKS = secondsToTicks(3.0);

/** `R-8.9` — `STUN_BASE_DURATION_S = 0.6` s. */
export const STUN_BASE_DURATION_S = 0.6;

/** `R-8.12` — `STUN_IMMUNITY_S = 1.5` s: how long the player cannot be stunned after a stun ends. */
export const STUN_IMMUNITY_S = 1.5;

/** `R-8.12` — {@link STUN_IMMUNITY_S} in ticks. */
export const STUN_IMMUNITY_TICKS = secondsToTicks(STUN_IMMUNITY_S);

/**
 * `R-8.9`, `R-3.11` — the player's stun duration in ticks: the base duration scaled by
 * `(1 − playerStatusResist)`, the resist clamped to `R-3.11`'s `[0, 0.9]`.
 */
export function playerStunTicks(statusResist: number): number {
  const resist = statusResist < 0 ? 0 : statusResist > 0.9 ? 0.9 : statusResist;
  return secondsToTicks(STUN_BASE_DURATION_S * (1 - resist));
}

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
  /** `R-21.10`: the new instance carries the contagion flag. */
  readonly contagion?: boolean;
}

/**
 * The context the container hands to effect hooks. The system supplies the two
 * world-facing callbacks (its spatial-hash query and its damage queue), keeping
 * this module free of any world/queue import.
 */
export interface StatusWorldHooks {
  /** Nearest enemy to `targetHandle` within `range` metres, else `null` (`R-8.3`). */
  readonly nearestEnemyWithin: (targetHandle: EntityHandle, range: number) => EntityHandle | null;
  /**
   * Queue a damage instance against `target` (the system's damage path, `R-8.5`).
   * `kind` is the `EffectKind` of the **instance that produced this damage**, so a
   * caller can attribute the hit to the status the sim actually ticked rather
   * than infer it from a loop variable, which would
   * label every periodic tick with the last-applied kind.
   */
  readonly dealDamageTo: (
    target: EntityHandle,
    amount: number,
    element: Element,
    bypassShield: boolean,
    kind: EffectKind,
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
  /**
   * `R-8.9`: the tick the stun ends; `-1` when never stunned. An absolute tick,
   * so no per-tick countdown is needed. Stun is not a `StatusInstance`, so
   * Cleanse never touches it (`R-8.10`).
   */
  private stunUntilTick = -1;
  /**
   * The owner's `Enemy.archetypeId` code, or `-1` for a non-enemy. The status
   * system refreshes it before each expiry pass; the flag's duration derives from
   * it (`eliteFreezeImmunityTicks`), so no duration is stored (`R-8.6`, `R-11.18`).
   */
  archetypeCode = -1;

  /**
   * The entity this container belongs to — the **status owner**. A container
   * sits on the entity whose statuses it holds, so periodic damage (`R-8.5`) and
   * on-apply arcs (`R-8.3`) must be dealt to *this* handle, never to
   * `StatusInstance.sourceHandle` (who applied the status — a different entity
   * when the applier is not the target). `0` when constructed without an owner
   * (a bare test container).
   */
  private readonly ownerHandle: EntityHandle;

  /**
   * The world callbacks for the current `tick` pass, or `null` outside it. Set
   * once per `tick` call so the container's stable `tickScratch.dealDamage`
   * closure can reach them without being rebuilt per instance (`AGENTS.md` §4:
   * no allocation on the fixed-timestep path).
   */
  private tickHooks: StatusWorldHooks | null = null;

  /**
   * One reusable `StatusTickArgs` for this container, allocated once and
   * rewritten per due instance in `tick`. `dealDamage` is a stable closure that
   * reads `tickHooks`, so a periodic tick allocates neither the args object nor
   * a closure. The `targetHandle` is the container's owner.
   */
  private readonly tickScratch: { -readonly [K in keyof StatusTickArgs]: StatusTickArgs[K] };

  constructor(ownerHandle: EntityHandle = 0 as EntityHandle) {
    this.ownerHandle = ownerHandle;
    this.tickScratch = {
      instance: null as unknown as StatusInstance,
      targetHandle: ownerHandle,
      nowTick: 0,
      tickDamage: 0,
      dealDamage: (damage: number, element: Element, bypassShield: boolean): void => {
        // The kind is the sim's own truth: `args.instance` is the due instance the
        // tick loop wrote just before calling this instance's `onTick`.
        this.tickHooks?.dealDamageTo(
          this.ownerHandle,
          damage,
          element,
          bypassShield,
          this.tickScratch.instance.kind,
        );
      },
    };
  }

  /** The monotonic creation ordinal the next instance receives (`R-8.1`). */
  get instanceCount(): number {
    return this.nextId;
  }

  /** Whether the Freeze-Immunity flag is set at `nowTick` (`R-8.6`). */
  isFreezeImmune(nowTick: number): boolean {
    return nowTick < this.freezeImmunityUntil;
  }

  /**
   * Grant the Freeze-Immunity flag from `nowTick` (`R-8.6`). Called by the Freeze
   * module's `onExpire`. The window is the elite's own for an elite code
   * (`R-11.18`), else `FREEZE_IMMUNITY_TICKS`.
   */
  grantFreezeImmunity(nowTick: number): void {
    this.freezeImmunityUntil =
      nowTick + (eliteFreezeImmunityTicks(this.archetypeCode) ?? FREEZE_IMMUNITY_TICKS);
  }

  /** `R-8.9`: the tick the stun ends (`-1` when never stunned); read by the `R-16.5` fold. */
  get stunEndTick(): number {
    return this.stunUntilTick;
  }

  /** `R-8.6`: the tick Freeze Immunity clears (`-1` when never immune); read by the `R-16.5` fold. */
  get freezeImmunityEndTick(): number {
    return this.freezeImmunityUntil;
  }

  /** `R-8.9`: stun for `durationTicks` from `nowTick`; a new stun takes the max remaining. */
  applyStun(nowTick: number, durationTicks: number): void {
    const until = nowTick + durationTicks;
    if (until > this.stunUntilTick) this.stunUntilTick = until;
  }

  /** Whether the owner is stunned at `nowTick` (`R-8.9`). */
  isStunned(nowTick: number): boolean {
    return nowTick < this.stunUntilTick;
  }

  /**
   * `R-8.9`/`R-8.3`: a stunned or frozen owner cannot move or act. The one
   * predicate the enemy AI reads, so "locked" has one definition.
   */
  isActionLocked(nowTick: number): boolean {
    return this.isStunned(nowTick) || this.countOf("Freeze") > 0;
  }

  /**
   * `R-8.3` (Shock, 麻痺): whether a live Shock instance paralyses the owner, so its movement and
   * attack timers run at `SHOCK_PARALYSIS_ACTION_RATE`.
   */
  isParalysed(): boolean {
    return this.countOf("Shock") > 0;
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
  applyStatus(
    kind: EffectKind,
    source: StatusSource,
    hooks?: StatusWorldHooks,
    durationMult = 1,
  ): StatusInstance | null {
    const def = statusEffectDef(kind);
    const incoming = this.formInstance(kind, source, durationMult);

    let substituted: StatusInstance | null = null;
    const existing = this.instancesOf(kind);
    const args: StatusStackArgs = {
      existing,
      incoming,
      freezeImmune: this.isFreezeImmune(source.nowTick),
      nowTick: source.nowTick,
      applyAs: (other: EffectKind): void => {
        substituted = this.applyStatus(other, source, hooks, durationMult);
      },
    };
    def.stackInto(args);
    // `stackInto` mutates `existing` by push/splice; reconcile the container so
    // the kind's instances become exactly `existing`, and the array stays in
    // ascending creation order (`R-8.1`) across all kinds.
    this.reconcileKind(kind, existing);

    this.enforceContainerCap();
    if (this.instances.includes(incoming)) {
      if (def.onApply !== undefined) def.onApply(this.applyArgs(incoming, source.nowTick, hooks));
      return incoming;
    }
    return substituted;
  }

  /**
   * Tick every live periodic instance due at `nowTick`, in ascending creation
   * order (`R-8.5`, `R-8.2`). Allocates nothing on the hot path: it walks the
   * instance array, writes the reused `tickArgs`/`dealDamage` scratch (created
   * once per container, not per tick), and calls the kind's `onTick`, which is a
   * no-op for non-periodic kinds.
   */
  tick(nowTick: number, hooks: StatusWorldHooks): void {
    // Bind the tick's world callbacks for the period of this pass; the stable
    // `dealDamage` closure below reads them, so nothing is allocated per tick.
    this.tickHooks = hooks;
    const args = this.tickScratch;
    for (let i = 0; i < this.instances.length; i += 1) {
      const instance = this.instances[i]!;
      const def = statusEffectDef(instance.kind);
      if (def.tickIntervalTicks === null) continue;
      if (instance.nextTickAt > nowTick) continue;
      args.instance = instance;
      args.nowTick = nowTick;
      args.tickDamage = def.tickFraction * instance.sourceDamage;
      def.onTick?.(args);
      instance.nextTickAt = nowTick + def.tickIntervalTicks;
    }
    this.tickHooks = null;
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
  private formInstance(
    kind: EffectKind,
    source: StatusSource,
    durationMult: number,
  ): StatusInstance {
    const def = statusEffectDef(kind);
    const instance: StatusInstance = {
      id: this.nextId,
      kind,
      stacks: 1,
      sourceHandle: source.sourceHandle,
      sourceDamage: source.sourceDamage,
      element: def.element ?? source.element,
      // `R-22.7`: a factor of 1 leaves the base duration exactly as authored.
      remainingTicks:
        durationMult === 1
          ? def.baseDurationTicks
          : Math.round(def.baseDurationTicks * durationMult),
      nextTickAt: def.tickIntervalTicks === null ? -1 : source.nowTick + def.tickIntervalTicks,
      magnitude: source.magnitude ?? def.defaultMagnitude,
      contagion: source.contagion === true,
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
      targetHandle: this.ownerHandle,
      nowTick,
      nearestEnemyWithin: hooks?.nearestEnemyWithin ?? (() => null),
      // The apply-arc hook (`R-8.3` Shock) carries no kind of its own — it is the
      // applying instance's effect, not a periodic tick — so adapt the 5-arg
      // world hook down to `StatusApplyArgs`'s 4-arg shape.
      dealDamageTo: (target, amount, element, bypassShield): void =>
        hooks?.dealDamageTo(target, amount, element, bypassShield, instance.kind),
    };
  }

  private expireArgs(instance: StatusInstance, nowTick: number): StatusExpireArgs {
    return {
      instance,
      targetHandle: this.ownerHandle,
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

/**
 * `R-8.2` — whether an entity may receive a status at all. A `DYING` or
 * invulnerable entity takes no status instance and emits no `StatusApplied`.
 * The caller resolves the two flags from its own health/invulnerability state;
 * this predicate is the single place the rule is encoded.
 */
export function canReceiveStatus(flags: { alive: boolean; invulnerable: boolean }): boolean {
  return flags.alive && !flags.invulnerable;
}

/**
 * `R-8.11` — whether a damage instance applies its status. An instance capped
 * to `0` deals no damage and applies no status; the caller passes the resolved
 * `cappedToZero` flag (boss `damageCapPerHit` / phase i-frames evaluated before
 * status application).
 */
export function instanceAppliesStatus(cappedToZero: boolean): boolean {
  return !cappedToZero;
}

/**
 * `R-8.10` — Cleanse. Removes the removable kinds (`Burn`, `Poison`, `Slow`,
 * `Shock`, `Vulnerability`), all ages (`CLEANSE_AGE_GATE_S = 0`), and **never**
 * Freeze or Stun. Stun is not a `StatusInstance` (it is `StunState`), so it is
 * outside this container by construction; Freeze instances are kept explicitly.
 */
export function cleanse(container: StatusContainer): void {
  for (let i = container.instances.length - 1; i >= 0; i -= 1) {
    const instance = container.instances[i]!;
    if (statusEffectDef(instance.kind).cleanseable) container.instances.splice(i, 1);
  }
}

/**
 * `R-8.9` — Stun. Not a stacking status: a new application takes the **max**
 * remaining duration, never a sum. A stunned entity cannot move, dash or fire
 * (`R-8.9`); that gating is the movement/ability systems' to read, and this
 * state is the value they read. Duration is scaled by `(1 − statusResist)` for
 * the player only (`R-8.9`, `R-3.11`) — the caller applies that scaling before
 * calling `apply`, so this state stays a plain max-duration holder.
 */
export class StunState {
  /** Remaining stun ticks; `0` when not stunned. */
  remainingTicks = 0;

  /** Whether the entity is stunned at all. */
  get stunned(): boolean {
    return this.remainingTicks > 0;
  }

  /** `R-8.9`: take the max of the current and the new duration. */
  apply(durationTicks: number): void {
    if (durationTicks > this.remainingTicks) this.remainingTicks = durationTicks;
  }

  /** Advance one tick, clamping at zero. */
  tick(): void {
    if (this.remainingTicks > 0) this.remainingTicks -= 1;
  }
}
