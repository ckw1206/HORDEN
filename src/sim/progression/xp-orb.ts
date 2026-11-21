/**
 * `sim/progression/xp-orb` — the `R-9.1`–`R-9.4` XP orb rules (`05` §2.1–§2.4).
 *
 * An orb is an entity on `LAYER_PICKUP` with sphere radius `ORB_RADIUS_M`
 * (`R-9.2`); its XP value is fixed at spawn (`R-9.1`, region multiplier applied
 * there) and never changes. The magnet (`R-9.4`) pulls an orb inside the magnet
 * radius toward the player at `MAGNET_PULL_SPEED_MPS`, and **the pull is
 * evaluated before the collection test on the same tick** — an orb pulled onto
 * the player is collected that tick. The ordering is the rule, so it is encoded
 * in {@link stepOrbMagnetAndPickup} rather than left to a caller.
 *
 * **Position.** These helpers take explicit positions rather than reading a
 * `Transform` store, so the rule stays pure. The progression state
 * (`./run-progression`) holds the orb list and the player position; this module
 * owns only the pure rule.
 *
 * Determinism (`AGENTS.md` §4): plain float arithmetic, no transcendental, no
 * allocation on the hot path, no key-order dependence.
 */

import { clamp, moveTowards } from "@/core/math";
import { segmentBlocked, type SolidSet } from "@/sim/world";
import { LODESTONE_PULL_SPEED_MPS } from "@/content/gear";
import {
  MAGNET_PULL_SPEED_MPS,
  MAGNET_RADIUS_MULT,
  ORB_RADIUS_M,
  PICKUP_RADIUS_BASE_M,
  XP_PER_TIER,
  XP_REGION_MULTIPLIER_SLOPE,
} from "./constants";

/**
 * `R-9.4` — whether an orb has been pulled (`pulled`) or not (`idle`); `R-23.30` — `vacuumed`
 * once a collected Lodestone has marked it, which it stays until it is collected.
 */
export type MagnetState = "idle" | "pulled" | "vacuumed";

/**
 * The mutable runtime state of one orb (`05` §2.1's `OrbComponent` plus the
 * position this module holds). `value` is fixed at spawn: only the spawn path
 * writes it, onto a pooled object ({@link resetOrb}).
 */
export interface OrbState {
  /** XP awarded on collection (`R-9.1`), fixed at spawn; `0` for a heal globe. */
  value: number;
  /**
   * HP restored on collection (`R-9.3`), before `healingEffectiveness`; `0` for an XP
   * orb; absent reads as `0`. A heal globe shares the orb pool and the collection
   * test (`16` §4.6).
   */
  healAmount?: number;
  /** `R-9.4` — pulled or idle. */
  magnetState: MagnetState;
  /** Orb centre, metres (XZ is the collection plane, `R-9.2`). */
  x: number;
  y: number;
  z: number;
}

/** Build one orb slot for the run's orb pool. Called only at pool construction. */
export function createOrb(): OrbState {
  return { value: 0, healAmount: 0, magnetState: "idle", x: 0, y: 0, z: 0 };
}

/**
 * Assign every {@link OrbState} field its default, so a reused slot carries
 * nothing of its previous orb (`13` §5.2's reset-on-acquire).
 */
export function resetOrb(orb: OrbState): void {
  orb.value = 0;
  orb.healAmount = 0;
  orb.magnetState = "idle";
  orb.x = 0;
  orb.y = 0;
  orb.z = 0;
}

/**
 * `R-9.1` — an orb's XP value at spawn: the tier's base `xpValue` multiplied by
 * the region XP multiplier `1 + 0.15 × (regionIndex - 1)`. A float; no rounding
 * (`05` §2.2). An unknown tier reads 0 rather than NaN (the loader validates
 * tier membership; this trusts valid input, `AGENTS.md` §4).
 */
export function orbValueAtSpawn(tier: string, regionIndex: number): number {
  const base = XP_PER_TIER[tier] ?? 0;
  return base * (1 + XP_REGION_MULTIPLIER_SLOPE * (regionIndex - 1));
}

/**
 * `R-9.1` — the region index an orb's value is scaled by, from the stage
 * machine's `regionIndex` (`R-13.1`).
 *
 * Survival's stage index is `0` (`06` §8.3: no regions). `R-9.1`'s
 * `1 + 0.15 × (regionIndex - 1)` names no Survival case; `R-1.12` gives Survival
 * no region term, so `0` reads as region 1 (multiplier 1.0), the same treatment
 * `R-11.5`'s region factor gives it (`sim/spawn/difficulty` `regionMult`).
 */
export function xpRegionIndex(stageRegionIndex: number): number {
  return stageRegionIndex < 1 ? 1 : stageRegionIndex;
}

/** `R-9.3` — the orb count a death creates (`dropCount`), defaulting to 1. */
export function dropCountFor(dropCount: number | undefined): number {
  return dropCount === undefined ? 1 : dropCount;
}

/**
 * `R-9.2` — the effective pickup radius: `PICKUP_RADIUS_BASE_M × (1 + Σpct)`.
 * `pickupRadiusPct` is the already-summed percentage bonus (the caller's stat
 * block supplies Σ; `05` §5.4).
 */
export function effectivePickupRadius(pickupRadiusPct: number): number {
  return PICKUP_RADIUS_BASE_M * (1 + pickupRadiusPct);
}

/**
 * `R-9.4` — the magnet radius: `pickupRadius × MAGNET_RADIUS_MULT`. Equal to the
 * pickup radius unless a future upgrade raises the mult.
 */
export function magnetRadius(pickupRadiusPct: number): number {
  return effectivePickupRadius(pickupRadiusPct) * MAGNET_RADIUS_MULT;
}

/** The XZ-plane distance between two points (`R-9.2`: collection is XZ). */
function distanceXZ(ax: number, az: number, bx: number, bz: number): number {
  return Math.sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz));
}

/**
 * `R-9.4`/`R-9.2` — advance one orb by one tick against the player: **pull
 * first** (when inside the magnet radius), **then test collection**, and return
 * whether the orb is now collected. `dt` is seconds (one tick is
 * `1 / TICKS_PER_SECOND`).
 *
 * The pull is a straight line at `MAGNET_PULL_SPEED_MPS`, with no orbit and no
 * deceleration (`R-9.4`). Collection is on the XZ plane (`R-9.2`), so only the
 * player's XZ position is needed — passed as scalars so no `Vec3` is allocated
 * on the per-tick path (`AGENTS.md` §4). The collection test uses the distance
 * **after** the pull, which is what makes an orb pulled onto the player collect
 * the same tick.
 */
export function stepOrbMagnetAndPickup(
  orb: Pick<OrbState, "magnetState" | "x" | "z">,
  playerX: number,
  playerZ: number,
  pickupRadiusPct: number,
  dt: number,
  magnetRadiusMult: number = MAGNET_RADIUS_MULT,
): boolean {
  const magnet = effectivePickupRadius(pickupRadiusPct) * magnetRadiusMult;
  const beforeDistance = distanceXZ(orb.x, orb.z, playerX, playerZ);

  // R-23.30: a vacuumed orb flies straight at the player whatever the magnet radius.
  if (orb.magnetState === "vacuumed") {
    stepVacuumed(orb, playerX, playerZ, beforeDistance, dt);
  } else if (beforeDistance <= magnet) {
    // R-9.4: pull first, when the orb is inside the magnet radius.
    const step = MAGNET_PULL_SPEED_MPS * dt;
    orb.x = moveTowards(orb.x, playerX, step);
    orb.z = moveTowards(orb.z, playerZ, step);
    orb.magnetState = "pulled";
  }

  // R-9.4: the collection test runs AFTER the pull, on the post-pull distance.
  const pickup = effectivePickupRadius(pickupRadiusPct);
  const afterDistance = distanceXZ(orb.x, orb.z, playerX, playerZ);
  return afterDistance <= pickup;
}

/**
 * `R-23.30` — move a vacuumed pickup `LODESTONE_PULL_SPEED_MPS × dt` along the straight line to
 * the player, landing on the player when the step would pass it. `distance` is the XZ distance
 * before the step.
 */
export function stepVacuumed(
  orb: Pick<OrbState, "x" | "z">,
  playerX: number,
  playerZ: number,
  distance: number,
  dt: number,
): void {
  const step = LODESTONE_PULL_SPEED_MPS * dt;
  if (distance <= step) {
    orb.x = playerX;
    orb.z = playerZ;
    return;
  }
  const t = step / distance;
  orb.x += (playerX - orb.x) * t;
  orb.z += (playerZ - orb.z) * t;
}

/** The arena an orb flees inside (`R-2.4` bounds, `R-2.2` obstacles). */
export interface OrbFleeBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * `R-1.19` — one tick of a fleeing orb, returning whether it is collected. It is collected
 * when it is within the pickup radius (`R-9.2`). Otherwise, inside `pickupRadius ×
 * fleeRadiusMult`, it moves `fleeSpeedMps × dt` straight away from the player on the XZ plane,
 * clamped to `bounds` less `ORB_RADIUS_M` (`R-2.4`). A step that would cross an obstacle in
 * `solids` is not taken, so the orb stays where it was. The magnet (`R-9.4`) does not act. An
 * orb exactly on the player is inside the pickup radius, so the direction is never a zero
 * vector.
 */
export function stepOrbFlee(
  orb: OrbState,
  playerX: number,
  playerZ: number,
  pickupRadiusPct: number,
  dt: number,
  fleeSpeedMps: number,
  fleeRadiusMult: number,
  bounds: OrbFleeBounds,
  solids: SolidSet | null,
): boolean {
  const pickup = effectivePickupRadius(pickupRadiusPct);
  const distance = distanceXZ(orb.x, orb.z, playerX, playerZ);
  if (distance <= pickup) return true;
  if (distance > pickup * fleeRadiusMult) return false;
  const step = (fleeSpeedMps * dt) / distance;
  const toX = clamp(
    orb.x + (orb.x - playerX) * step,
    bounds.minX + ORB_RADIUS_M,
    bounds.maxX - ORB_RADIUS_M,
  );
  const toZ = clamp(
    orb.z + (orb.z - playerZ) * step,
    bounds.minZ + ORB_RADIUS_M,
    bounds.maxZ - ORB_RADIUS_M,
  );
  if (solids !== null && segmentBlocked(solids, orb.x, orb.z, toX, toZ, orb.y, 2 * ORB_RADIUS_M)) {
    return false;
  }
  orb.x = toX;
  orb.z = toZ;
  return false;
}
