/**
 * `sim/abilities/targeting-side` — the firing path's **read side**: resolving the
 * muzzle, the aim and the homing target for one ready ability instance (`R-5.6`,
 * `R-5.7`, `R-5.8`; L2).
 *
 * **Why a separate module.** `ability-system.ts` is the per-tick driver; it must
 * not also own how a target and a muzzle are read. This module is the single place
 * the `R-5.6` target selection and the caster's transform are turned into the
 * emission inputs a behaviour consumes, so the driver stays "walk the plan and
 * fire" and the reading rules have one home.
 *
 * **Where the target comes from.** `TargetingSystem` (order 600) resolves each
 * pending request against the `R-2.10` grid and writes the chosen handle into the
 * `Target` store, keyed by the instance's slot index (`R-5.6`). The ability system
 * (order 700) reads that row — which is why `R-5.6`'s selection is *not* repeated
 * here: this module resolves a **position** for an already-selected handle, and
 * asks for a fresh selection only when the row is empty.
 *
 * **Hot path (`AGENTS.md` §4).** Every read here is a `forEachRow`/`get` on an
 * existing store and writes primitives into caller-owned scratch. Nothing is
 * allocated per tick.
 *
 * **Determinism (`AGENTS.md` §4).** No `Map`/`Set` iteration decides a result:
 * the target row is read by slot index, and the store walks used here are
 * ascending-index walks (`R-2.11`). The aim angle uses `atan2`, which `R-16.6`
 * permits for geometry and never as a tie-break key.
 */

import { idx, type EntityHandle } from "@/core/ecs";
import type { TargetStrategy } from "@/content/keys";
import { atan2Of } from "@/core/math";
import type { Sim } from "../bootstrap";

/** A resolved muzzle and aim for one ability instance's fire. */
export interface FireAim {
  /** The caster's handle — the projectile's `ownerHandle`. */
  ownerHandle: EntityHandle | null;
  /** Muzzle position, metres. */
  originX: number;
  originY: number;
  originZ: number;
  /** `R-5.10` — aim in the XZ plane, radians. */
  aimRad: number;
  /** `R-5.8` — the homing target, or `null`. */
  homingTarget: EntityHandle | null;
}

/**
 * The caster for a player ability: the run's player entity, resolved from the
 * `Player` store (`02` §4.4's seat for "which entity is the player").
 *
 * One player in the MVP, so "the first row" is the whole answer and no iteration
 * order decides anything.
 */
export function casterHandleFor(sim: Sim): EntityHandle | null {
  const store = sim.world.stores.byName.get("Player") as
    { forEachRow(fn: (index: number, row: Record<string, number>) => void): void } | undefined;
  if (store === undefined) return null;
  let found: EntityHandle | null = null;
  store.forEachRow((index) => {
    if (found === null) found = index as EntityHandle;
  });
  return found;
}

/**
 * Resolve the emission inputs for one instance's fire, writing them into `out`
 * (caller-owned, reused — `AGENTS.md` §4).
 *
 * The order is:
 * 1. The caster's handle from the `Player` store; with no caster there is no
 *    origin, so the result is "cannot fire".
 * 2. The muzzle from the caster's `Transform` row, falling back to the mirrored
 *    `progression.playerX/playerZ` the HUD reads when a transform row is absent
 *    (the same fallback `sim/ai/enemy-attack-system` uses, so one source wins).
 * 3. The target handle from the `Target` store's row for the instance's **slot
 *    index** — the row `TargetingSystem` wrote this tick (`R-5.6`).
 * 4. The aim as the XZ angle from muzzle to target; with no target the aim is the
 *    caster's facing, so a self-centred ability still has a direction rather than
 *    a fabricated one.
 *
 * Returns `true` when the instance can fire this tick.
 */
export function resolveFireAim(sim: Sim, slotIndex: number, out: FireAim): boolean {
  const owner = casterHandleFor(sim);
  if (owner === null) return false;
  out.ownerHandle = owner;

  const transform = sim.world.stores.byName.get("Transform") as
    { get(index: number): Record<string, number> | undefined } | undefined;
  const self = transform?.get(idx(owner));
  out.originX = self?.["x"] ?? sim.world.progression.playerX;
  out.originY = self?.["y"] ?? 0;
  out.originZ = self?.["z"] ?? sim.world.progression.playerZ;

  const target = targetHandleFor(sim, slotIndex);
  if (target === null) {
    // No selected target: aim along the caster's facing so a `self_centered`
    // ability still emits a deterministic direction. `facingZ`/`facingX` are the
    // transform's own facing columns (`R-3.14`); no target is invented.
    out.homingTarget = null;
    out.aimRad = self === undefined ? 0 : atan2Of(self["facingZ"] ?? 0, self["facingX"] ?? 1);
    return true;
  }

  const targetPos = transform?.get(idx(target));
  if (targetPos === undefined) {
    // The selected handle has no transform this tick: it despawned between the
    // targeting pass and this one. Aim along the facing rather than inventing a
    // position; the damage path will find nothing to hit, which is honest.
    out.homingTarget = null;
    out.aimRad = self === undefined ? 0 : atan2Of(self["facingZ"] ?? 0, self["facingX"] ?? 1);
    return true;
  }

  const dx = (targetPos["x"] ?? 0) - out.originX;
  const dz = (targetPos["z"] ?? 0) - out.originZ;
  out.aimRad = atan2Of(dz, dx);
  out.homingTarget = target;
  return true;
}

/**
 * The selected target handle for an instance's slot (`R-5.6`), or `null` when the
 * row is absent, empty, or zero.
 *
 * A zero handle is the store's "no target" encoding — `TargetingSystem` writes
 * `handle ?? 0` — so it is treated as no target rather than as entity 0.
 *
 * **Hot path (`AGENTS.md` §4, `13` §6.1 rule 1).** The `AbilitySystem`'s target
 * oracle calls this once per ability instance per tick, so it must not allocate.
 * Reading the whole row through `TargetStore.get` would build a
 * fresh object every call, so this reads the single field instead, via the
 * store's non-allocating `field` accessor.
 */
export function targetHandleFor(sim: Sim, slotIndex: number): EntityHandle | null {
  const store = sim.world.stores.byName.get("Target") as
    { field(index: number, name: "targetHandle"): number | undefined } | undefined;
  const handle = store?.field(slotIndex, "targetHandle");
  // `undefined` is "no row"; `0` is the store's encoded "no target". Both mean no
  // target, and neither may be confused with a real handle.
  if (handle === undefined || handle === 0) return null;
  return handle as EntityHandle;
}

/**
 * `R-5.6` — whether an instance's slot has a resolved target this tick. This is
 * the predicate the `AbilitySystem`'s default {@link TargetOracle} consults, and
 * it is declared here so the read rules have one home.
 */
export function slotHasTarget(sim: Sim, slotIndex: number): boolean {
  return targetHandleFor(sim, slotIndex) !== null;
}

/**
 * Whether a targeting strategy resolves for the `R-5.3` readiness test, as opposed
 * to being unable to. Every strategy resolves: `self_centered` resolves to the
 * caster itself (`R-5.6`: "origin = the caster; no target id"). A keyed table over
 * the strategy union (a missing member is a compile error) rather than a branch on
 * the strategy name (`AGENTS.md` §3). The offer filter (`sim/upgrades/deliverable`)
 * reads this.
 */
const STRATEGY_YIELDS_TARGET: Readonly<Record<TargetStrategy, boolean>> = {
  nearest: true,
  lowest_health: true,
  highest_health: true,
  random_valid: true,
  directional: true,
  ground_targeted: true,
  self_centered: true,
};

/** Whether an ability with `strategy` can pass the `R-5.3` readiness test. */
export function strategyYieldsTarget(strategy: TargetStrategy): boolean {
  return STRATEGY_YIELDS_TARGET[strategy];
}

/**
 * Whether a strategy's result lives in the slot's `Target` row. `self_centered`
 * has no target id (`R-5.6`); its readiness is "a hostile unit is within the
 * ability's reach of the caster" instead.
 */
const STRATEGY_USES_TARGET_ROW: Readonly<Record<TargetStrategy, boolean>> = {
  nearest: true,
  lowest_health: true,
  highest_health: true,
  random_valid: true,
  directional: true,
  ground_targeted: true,
  self_centered: false,
};

/** Whether `strategy` writes a handle into the slot's `Target` row. */
export function strategyUsesTargetRow(strategy: TargetStrategy): boolean {
  return STRATEGY_USES_TARGET_ROW[strategy];
}
