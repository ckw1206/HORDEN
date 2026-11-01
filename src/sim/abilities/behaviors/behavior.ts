/**
 * `sim/abilities/behaviors/behavior` — the ability-behaviour contract
 * (`04` §4.2/§4.3, L2).
 *
 * A **behaviour** is how one instance produces its effect. It is created by a
 * {@link BehaviorFactory} resolved from the instance's `deliveryKind` through
 * `sim/abilities/behaviors/registry` — the single dispatch table (`R-10.14`,
 * `04` §4.4). No module outside that registry branches on `deliveryKind`, so a
 * new behaviour is a new factory file plus one registry line and never an edit
 * to a system.
 *
 * The interface is declared here, apart from the registry, so a factory
 * implementation imports the contract without importing the table that imports
 * it (the same `IR-8` cycle `sim/systems/system-def` avoids). The seven MVP
 * factories land in M3 T42 with the firing path; this task ships the contract and
 * the registry seam, and proves the registry property with a test (`04` §4.5).
 *
 * Determinism (`AGENTS.md` §4). A behaviour never reads a wall clock or the
 * engine's unseeded random source: every random draw names a `core/rng` stream
 * (`04` §4.3 rule 4). Behaviour methods are called from the fixed-timestep path,
 * so they allocate nothing.
 */

import type { AbilityInstance } from "../instance";

/**
 * The per-tick context a behaviour reads (`04` §4.2). It is intentionally
 * opaque here — the concrete sim/combat handles are wired by the firing path
 * (M3 T42) — but it is the *shape* every factory receives, so the contract is
 * fixed before any implementation exists.
 */
export interface BehaviorContext {
  /** The immutable content record the instance was built from (`04` §4.2). */
  readonly defId: string;
}

/**
 * The runtime behaviour of one ability instance (`04` §4.3).
 *
 * The methods are the per-tick contract: `isReady` decides whether the trigger
 * fires this tick, `fire` produces the effect (at most once per tick, never
 * recursing — `R-18.6`), `tick` advances internal state every tick, and the
 * optional `teardown` returns pooled resources on evolution or despawn.
 */
export interface Behavior {
  /** True when this instance's trigger is met this tick (`R-5.3`, `R-5.15`). */
  isReady(instance: AbilityInstance): boolean;
  /** Produce the effect for this tick; returns the cooldown anchor ticks. */
  fire(instance: AbilityInstance): number;
  /** Advance internal state; called every tick regardless of readiness. */
  tick(instance: AbilityInstance): void;
  /** Optional: release pooled resources on evolution or despawn. */
  teardown?(instance: AbilityInstance): void;
}

/**
 * A factory for a `Behavior`, called once per instance creation (`04` §4.2).
 * The MVP signature takes the context the firing path builds; it is `readonly`
 * input plus the instance, so a factory owns no cross-instance state.
 */
export type BehaviorFactory = (ctx: BehaviorContext, instance: AbilityInstance) => Behavior;
