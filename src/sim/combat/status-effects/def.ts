/**
 * `sim/combat/status-effects/def` — the status instance shape and the effect
 * descriptor vocabulary (`03-combat.md` §9, `10-modules.md` §8 R3, §7.6's
 * add-a-status-effect recipe). A **leaf** module: it imports `core`
 * and `content/keys` only and is imported by both the per-effect modules and
 * the dispatch registry, never the reverse.
 *
 * It exists so an effect module can name `StatusInstance`/`StatusEffectDef`
 * without importing `status.ts` (the container, which imports the registry,
 * which imports the effect modules — an `IR-8` cycle `dependency-cruiser`
 * forbids, type-only edges included).
 *
 * **Why the descriptor is data, not code.** `10` §9 (NS-1): no code outside a
 * registry's own entry may branch on a content `kind`. A new status is a new
 * effect module plus one `STATUS_EFFECT_REGISTRY` line plus one `EffectKind`
 * member. The container calls `STATUS_EFFECT_REGISTRY[incoming.kind]` and never
 * compares a `kind` itself.
 *
 * Determinism (`AGENTS.md` §4, `R-16.4`). Nothing here iterates a `Map`/`Set`
 * or an object's keys for an outcome: a container holds its instances in a plain
 * array, insertion-ordered, and the `id` is a monotonic creation ordinal
 * (`R-8.1`).
 */

import type { Element } from "@/core/content-enums";
import type { EntityHandle } from "@/core/ids";
import type { EffectKind } from "@/content/keys";

/** `R-8.1` — the concurrent-instance cap across all kinds on one entity. */
export const STATUS_MAX_INSTANCES = 12;

/**
 * One live status instance (`03` §9's `StatusInstance` shape). A container holds
 * at most `STATUS_MAX_INSTANCES` of these across all kinds (`R-8.1`).
 */
export interface StatusInstance {
  /** Monotonic creation ordinal within the container (`R-8.1`'s ordering key). */
  id: number;
  /** The dispatch key (`EffectKind`, `content/keys`). */
  kind: EffectKind;
  /** Per-kind stack count carried on the instance (`R-8.3`). */
  stacks: number;
  /** Who applied it; `null` for a source-less application. */
  sourceHandle: EntityHandle | null;
  /** `S` of `R-8.5`, captured once at application and never recomputed. */
  sourceDamage: number;
  /** The instance's element; `R-8.3`'s per-effect element, or the applied one. */
  element: Element;
  /** Ticks left before expiry (`R-8.1`); expiry is evaluated after damage. */
  remainingTicks: number;
  /** The tick at which the next periodic tick is due; `-1` for non-periodic. */
  nextTickAt: number;
  /** Slow magnitude (`R-8.3`/`R-8.8`); `0` for every non-Slow kind. */
  magnitude: number;
  /** `R-21.10`: the instance spreads to nearby enemies when its bearer dies. */
  contagion: boolean;
}

/**
 * The per-effect stacking descriptor (`R-8.4`). `stackInto` is the whole
 * `R-8.4` row for one effect; the container does not know any effect's rule,
 * it only calls this and then enforces the container cap (`R-8.1`).
 */
export interface StatusEffectDef {
  /** The dispatch key this descriptor registers under. */
  readonly kind: EffectKind;
  /** `R-8.3`'s effect element, or `null` for the elementless effects (Slow, Vulnerability). */
  readonly element: Element | null;
  /** `R-8.3`'s stacking model, for audit and tests; the behaviour is `stackInto`. */
  readonly stackModel: "independent" | "strongest-wins" | "refresh";
  /** `R-8.3`'s max concurrent stacks of this kind. */
  readonly maxStacks: number;
  /** `R-8.3`'s base duration in ticks (`remainingTicks` a fresh instance gets). */
  readonly baseDurationTicks: number;
  /** `R-8.3`'s tick interval in ticks, or `null` for a non-periodic kind. */
  readonly tickIntervalTicks: number | null;
  /**
   * `R-8.5`'s per-tick fraction, applied to the captured `S`; `0` for a
   * non-periodic kind. Carried as data so the container computes a tick's damage
   * without branching on a kind.
   */
  readonly tickFraction: number;
  /**
   * `R-8.3`'s default magnitude for a kind whose magnitude matters (Slow's
   * `SLOW_DEFAULT_MAGNITUDE = 0.30`); `0` for every other kind. Data-driven so
   * the container defaults a magnitude without branching on a kind.
   */
  readonly defaultMagnitude: number;
  /**
   * `R-8.10` — whether Cleanse removes instances of this kind. `true` for the
   * removable set (Burn, Poison, Slow, Shock, Vulnerability), `false` for Freeze
   * (a hard lock with its own immunity window). Data-driven so Cleanse never
   * branches on a kind.
   */
  readonly cleanseable: boolean;
  /**
   * `R-8.4` for this kind: given the instances of this kind already on the
   * target, resolve the incoming application. Implementations push/replace/evict
   * in `existing` and may return a *different* kind to apply (Freeze's immunity
   * branch hands back Slow, `R-8.6`).
   */
  stackInto(args: StatusStackArgs): void;
  /** `R-8.4`: run once when an application of this kind is accepted. */
  onApply?(args: StatusApplyArgs): void;
  /** `R-8.5`: the periodic tick for this kind, if periodic. */
  onTick?(args: StatusTickArgs): void;
  /** `R-8.6`: run when an instance of this kind expires. */
  onExpire?(args: StatusExpireArgs): void;
}

/** The instances of one kind on a target, plus the incoming application. */
export interface StatusStackArgs {
  /** Live instances of `kind` on the target, in creation order (mutable). */
  readonly existing: StatusInstance[];
  /** The fully-formed incoming instance. */
  readonly incoming: StatusInstance;
  /** Whether the target currently carries Freeze Immunity (`R-8.6`). */
  readonly freezeImmune: boolean;
  /** The sim tick the application happens on. */
  readonly nowTick: number;
  /**
   * Apply the incoming application *as another kind* instead (Freeze → Slow,
   * `R-8.6`). The container builds the substitute instance from the same source
   * context, so the effect module does not construct instances.
   */
  applyAs(kind: EffectKind): void;
}

/** Context handed to an on-apply effect (`R-8.3`'s Shock arc). */
export interface StatusApplyArgs {
  readonly instance: StatusInstance;
  readonly targetHandle: EntityHandle;
  readonly nowTick: number;
  /**
   * Find the nearest enemy to `targetHandle` within `range` metres, or `null`.
   * Implementation is the system's (the spatial hash is not a leaf concern).
   */
  readonly nearestEnemyWithin: (targetHandle: EntityHandle, range: number) => EntityHandle | null;
  /** Queue one damage instance against `target` (`R-8.3`'s Shock arc). */
  readonly dealDamageTo: (
    target: EntityHandle,
    amount: number,
    element: Element,
    bypassShield: boolean,
  ) => void;
}

/** Context handed to a periodic tick (`R-8.5`). */
export interface StatusTickArgs {
  readonly instance: StatusInstance;
  readonly targetHandle: EntityHandle;
  readonly nowTick: number;
  /** The post-mitigation damage this tick deals (already fraction × `S`). */
  readonly tickDamage: number;
  /** Queue one damage instance at the container's owner (`R-8.5`, `R-8.2`). */
  readonly dealDamage: (tickDamage: number, element: Element, bypassShield: boolean) => void;
}

/** Context handed to an expiry (`R-8.6`). */
export interface StatusExpireArgs {
  readonly instance: StatusInstance;
  readonly targetHandle: EntityHandle;
  readonly nowTick: number;
  /** Grant the target's Freeze-Immunity flag (`R-8.6`). */
  readonly onFreezeExpired: () => void;
}
