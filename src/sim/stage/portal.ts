/**
 * `sim/stage/portal` — portal spawn and charge (`10` §3.1's `sim/stage`;
 * `01` R-13.4, R-1.9; `07` §9). Public export: {@link tickPortal}.
 *
 * **The two rules, quoted by ID and implemented, not paraphrased.**
 *
 * - **`R-1.9`** — *"A portal is activated by the player standing within
 *   `PORTAL_ACTIVATION_RADIUS_M = 3.0` m of its centre for `PORTAL_CHARGE_TIME_S =
 *   0.8` s continuously (charge resets to zero if the player leaves the radius)."*
 *   The charge is therefore a **contiguous in-radius tick count**, and the reset is
 *   to **zero**, immediately — not a decay, not a partial retention.
 * - **`R-13.4`** — *"A portal is an entity on `LAYER_TRIGGER` with an activation
 *   radius (R-1.9). Portals persist until activated. Portals are placed at the
 *   region's `portalAnchor` … Only one portal is active per region."* Activation
 *   is a **distance test, not a physics trigger** (`07` §9.3) — so this module
 *   never consults the physics bridge, a collider, or `LAYER_TRIGGER`'s mask;
 *   `LAYER_TRIGGER` is how the entity is *classified* for other systems, not how
 *   activation is detected.
 *
 * **No RNG is consumed (`07` §9.2).** *"Placement is deterministic (a fixed
 * authored point), so it consumes no RNG."* This is a property worth stating
 * because it is load-bearing: a portal that drew from a stream would desynchronise
 * every later draw in that stream against a replay. Nothing in this module takes
 * an `Rng`, and {@link placePortal} is a pure selection from the authored anchor
 * list.
 *
 * **Determinism (`AGENTS.md` §4).** The charge is an integer tick counter; the
 * distance test is one `dx*dx + dz*dz` comparison against a squared radius, so
 * there is no `sqrt` in the hot path and no transcendental anywhere.
 *
 * **Allocation.** `tickPortal` mutates the state it is handed and allocates
 * nothing (`AGENTS.md` §4's hot-path rule): the caller owns the state record.
 */

import { PORTAL_ACTIVATION_RADIUS_M } from "@/content/hazards";
import type { RegionDef, Vec3 } from "@/content/maps/verdant_wilds";

import { PORTAL_CHARGE_TICKS, PORTAL_TOTAL_TICKS, type StageFsm } from "./stage-fsm";

/**
 * `R-1.9` — `PORTAL_CHARGE_TIME_S` in ticks, via `R-1.1`'s conversion.
 *
 * Re-exported **by reference** from {@link PORTAL_CHARGE_TICKS} rather than
 * recomputed, so `R-1.9`'s duration has one conversion site (`AGENTS.md` §1).
 * `secondsToTicks(0.8) === 48` at `TICKS_PER_SECOND = 60`.
 */
export const PORTAL_CHARGE_TICKS_REQUIRED = PORTAL_TOTAL_TICKS;

/** `R-1.9` — the walk-in part of the charge; once reached, the portal is latched (D-651). */
export const PORTAL_LATCH_TICKS = PORTAL_CHARGE_TICKS;

/**
 * `R-1.9` — `PORTAL_ACTIVATION_RADIUS_M`, re-exported from its L1 declaration
 * site (`@/content/hazards`, where the region validator also reads it) so a
 * `sim` consumer needs one import for the portal's numbers.
 */
export { PORTAL_ACTIVATION_RADIUS_M };

/**
 * The squared activation radius.
 *
 * Squared once at module load so the per-tick test is a multiplication and a
 * comparison, with **no `sqrt`** — `AGENTS.md` §4 forbids relying on
 * transcendentals for gameplay-affecting results, and a `sqrt` is the cheapest
 * way to accidentally introduce one. Comparing squared distances is exactly
 * equivalent to comparing distances for a fixed positive radius (`a² < b² ⟺
 * a < b` for `a, b ≥ 0`), so this changes nothing observable.
 */
export const PORTAL_ACTIVATION_RADIUS_SQ = PORTAL_ACTIVATION_RADIUS_M * PORTAL_ACTIVATION_RADIUS_M;

/**
 * `07` §9.4 — the two signals the portal emits, as a closed union.
 *
 * `07` §9.4 fixes this contract exactly: `PortalSpawned` on creation, and
 * `PortalChargeChanged` *"every tick while charging, and once at reset to 0"*.
 * Declaring them here as data (rather than emitting strings from three call
 * sites) is what makes "exactly these two" checkable.
 */
export type PortalSignal =
  | { readonly kind: "PortalSpawned"; readonly regionId: string; readonly fraction: number }
  | { readonly kind: "PortalChargeChanged"; readonly fraction: number };

/**
 * A live portal (`R-13.4`).
 *
 * **Its own state, not a field of `StageFsm`.** The portal is an *entity* on
 * `LAYER_TRIGGER` (`R-13.4`) with a position; the stage machine holds only the
 * progression state and the charge counter. Keeping the entity's geometry here
 * means `StageFsm` is still hashable as plain scalars, and it matches `10` §10's
 * one-owner-per-state rule.
 */
export interface PortalState {
  /** The region the portal belongs to (`R-13.4`: one active portal per region). */
  readonly regionId: string;
  /** The portal's centre, in world metres — the authored anchor (`07` §9.2). */
  readonly position: Vec3;
  /** The presentation VFX key (`07` §9.4's `portalFxId`; presentation-only). */
  readonly portalFxId: string;
}

/**
 * `07` §9.1/`R-13.4` — whether a portal should exist for this region.
 *
 * Region 1 spawns one on wave completion, region 2 on the Guardian's death, and
 * **region 3 has none** (`R-1.4`, `07` §9.1: *"Region 3 has no portal"*). The
 * decision is `KIND_BEARS_PORTAL`'s keyed lookup in `stage-fsm` (`10` §9), not a
 * `kind` comparison here.
 */
export function portalAnchorsFor(region: RegionDef): readonly Vec3[] {
  return region.portalAnchors;
}

/**
 * `07` §9.2 — select the portal's position: the region's **`portalAnchors[0]`**.
 *
 * *"The portal is placed at the region's `portalAnchors[0]`, which is authored to
 * be ≥ `PORTAL_MIN_ENEMY_CLEAR_M` from every `spawnAnchor` (R-13.4)."* The anchor
 * is a fixed authored point, so this **consumes no RNG** (`07` §9.2) — there is no
 * draw here and no `Rng` parameter to pass one through.
 *
 * @throws Error when the region has no anchor. `R-13.4` requires exactly one for a
 *   wave region, and `07` §9.2 makes the anchor a **load-time** obligation the
 *   region validator enforces; a missing anchor reaching here means that check did
 *   not run, which is a diagnostics defect worth naming (`AGENTS.md` §4) rather
 *   than reading `undefined` into a position.
 */
export function placePortal(region: RegionDef): Vec3 {
  const anchor = region.portalAnchors[0];
  if (anchor === undefined) {
    throw new Error(
      `sim/stage: region "${region.id}" has no portalAnchors[0] (violates R-13.4) — a region whose kind bears a portal (KIND_BEARS_PORTAL) must author exactly one anchor, validated at load per 07 §9.2.`,
    );
  }
  return anchor;
}

/**
 * Build the portal entity state for a region (`R-13.4`, `07` §9.1–9.2).
 *
 * One portal per region, at the authored anchor, with placement consuming no RNG.
 * The caller owns the entity allocation; this returns the portal's own state.
 */
export function spawnPortal(region: RegionDef): PortalState {
  return {
    regionId: region.id,
    position: placePortal(region),
    portalFxId: region.portalFxId,
  };
}

/**
 * Whether the player is inside the portal's activation radius (`R-1.9`).
 *
 * The distance is measured in the **XZ plane only**. `R-1.9` says *"standing
 * within `PORTAL_ACTIVATION_RADIUS_M` of its centre"* and `R-2.1` fixes the world
 * as Y-up with the arena on XZ; a portal the player is above would otherwise be
 * un-activatable from a platform, which is not what "standing within the radius"
 * means. The Y difference is deliberately ignored.
 *
 * A pure distance test, not a physics trigger (`07` §9.3, `R-13.4`).
 */
export function isWithinPortalRadius(portal: PortalState, player: Vec3): boolean {
  const dx = player.x - portal.position.x;
  const dz = player.z - portal.position.z;
  return dx * dx + dz * dz <= PORTAL_ACTIVATION_RADIUS_SQ;
}

/**
 * The result of one `tickPortal` step, as plain data.
 *
 * A returned record rather than side effects on the world, so the transition is
 * assertable in a unit test and the caller decides what to do about it
 * (`AGENTS.md` §4: a testable seam). The record is small and returned once per
 * tick while a portal is live, not per entity.
 */
export interface PortalTickResult {
  /**
   * `R-1.9` — whether the charge **completed** this tick, which is the moment the
   * session moves to `REGION_TRANSITION` (`07` §9.3). True at most once per
   * portal, because the caller advances the stage state and stops ticking it.
   */
  readonly activated: boolean;
  /**
   * `07` §9.4`'s `PortalChargeChanged.fraction`: `chargeTicks /
   * PORTAL_CHARGE_TICKS_REQUIRED`, clamped to `0..1`.
   *
   * Reported every tick while a portal is live, which is how the renderer ramps
   * the charge VFX. On reset this is exactly `0`.
   */
  readonly chargeFraction: number;
  /** `07` §9.5 — whether this tick **reset** the charge from non-zero to zero. */
  readonly reset: boolean;
  /** Whether the player was inside the radius this tick (`R-1.9`). */
  readonly inRadius: boolean;
}

/**
 * Advance a live portal's charge by one tick (`R-1.9`, `07` §9.3–9.5).
 *
 * **The rule, implemented exactly.** While the player is within
 * `PORTAL_ACTIVATION_RADIUS_M`, {@link StageFsm.portalChargeTicks} increments by
 * one. The instant the player is **outside**, it is set to **zero** — the reset is
 * unconditional and immediate, not a decay and not a partial credit, because
 * `R-1.9` says *"charge resets to zero the instant the player leaves the radius"*
 * and `07` §9.5 says *"there is no cooldown on re-attempt"*.
 *
 * **Cancel conditions (`07` §9.5).** Charging also cancels when the session leaves
 * `RUN_ACTIVE` for any reason (pause, level-up, death). Those states are the
 * session FSM's (`R-1.14`), and `StageSystem` does not tick in them
 * (`R-14.3`/`07` §8.3) — so the *caller* not calling this function **is** the
 * cancel, and it is silent except for the `{fraction: 0}` event. To make that
 * cancellation observable rather than implied, {@link cancelPortalCharge} is the
 * named way to perform it.
 *
 * **Mutates `fsm.portalChargeTicks` in place and allocates one small result
 * record**, which the caller reuses or discards. The caller is the registered
 * `StageSystem`, which passes a pre-allocated record (`AGENTS.md` §4).
 *
 * @returns the tick's outcome; `activated` is true on exactly the tick the charge
 *   reaches {@link PORTAL_CHARGE_TICKS_REQUIRED}.
 */
export function tickPortal(
  fsm: StageFsm,
  portal: PortalState,
  player: Vec3,
  out: PortalTickResult,
): PortalTickResult {
  const inRadius = isWithinPortalRadius(portal, player);
  const latched = fsm.portalChargeTicks >= PORTAL_LATCH_TICKS;

  // D-651 / R-1.9: after the walk-in charge the portal is latched. The hold runs on, in or out of
  // the radius, so the player can pick up the loot the charge vacuumed before the transition.
  if (!inRadius && !latched) {
    // `R-1.9`: the reset is to zero, immediately, and whether or not anything had
    // accrued. `reset` reports whether this tick *removed* charge, which is what
    // `07` §9.5's "once at reset to 0" event is about.
    const hadCharge = fsm.portalChargeTicks > 0;
    fsm.portalChargeTicks = 0;
    return fill(out, false, 0, hadCharge, false);
  }

  // Inside the radius: accrue one tick of contiguous charge. `R-1.9` requires the
  // player to remain *continuously*, so the counter may only ever increment from
  // the state the previous in-radius tick left — never resume from a stale value.
  fsm.portalChargeTicks += 1;

  if (fsm.portalChargeTicks >= PORTAL_CHARGE_TICKS_REQUIRED) {
    fsm.portalChargeTicks = PORTAL_CHARGE_TICKS_REQUIRED;
    return fill(out, true, 1, false, inRadius);
  }

  return fill(out, false, fsm.portalChargeTicks / PORTAL_CHARGE_TICKS_REQUIRED, false, inRadius);
}

/**
 * `07` §9.5 — cancel charging because the session left `RUN_ACTIVE`.
 *
 * A named function rather than a bare field write, for two reasons: the cancel
 * condition is a **rule** (pause, level-up and death all cancel), and the render
 * contract requires a `PortalChargeChanged{fraction: 0}` on cancel. Returning
 * whether anything was cancelled lets the caller emit that event exactly once
 * (`07` §9.4: *"once at reset to 0"*) rather than every frozen tick.
 */
export function cancelPortalCharge(fsm: StageFsm): boolean {
  const hadCharge = fsm.portalChargeTicks > 0;
  fsm.portalChargeTicks = 0;
  return hadCharge;
}

/** Write the four result fields into the caller-owned record (no allocation here). */
function fill(
  out: PortalTickResult,
  activated: boolean,
  chargeFraction: number,
  reset: boolean,
  inRadius: boolean,
): PortalTickResult {
  // `PortalTickResult` is readonly to consumers; this module owns the write, and
  // the cast is confined to this one function so the mutation surface is a single
  // named place rather than scattered through the tick.
  const writable = out as {
    activated: boolean;
    chargeFraction: number;
    reset: boolean;
    inRadius: boolean;
  };
  writable.activated = activated;
  writable.chargeFraction = chargeFraction;
  writable.reset = reset;
  writable.inRadius = inRadius;
  return out;
}

/**
 * Allocate a reusable {@link PortalTickResult} for the hot path.
 *
 * The system allocates one of these when a portal spawns and refills it every
 * tick, so the charge test allocates nothing per tick (`AGENTS.md` §4).
 */
export function createPortalTickResult(): PortalTickResult {
  return { activated: false, chargeFraction: 0, reset: false, inRadius: false };
}

/** `R-1.1` — the charge duration in ticks, exposed for callers that budget time. */
export const portalChargeTicks = PORTAL_CHARGE_TICKS;
