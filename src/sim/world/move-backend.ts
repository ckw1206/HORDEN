/**
 * `sim/world/move-backend` — the seam between the movers and the static world's collision
 * resolver (`DECISIONS.md` D-527, D-528, D-529; `docs/design/research/physics-engine-spike.md` §7).
 *
 * The enemy movement system resolves each enemy's candidate step, and the boss movement code each
 * boss step and feeler, against the static world. `initPhysics` installs the engine's backend, so
 * every run after the wasm loads resolves through the engine. With none installed (a world built
 * before `initPhysics`, or a pure-function test fixture with no region) the stock `slideXZ` and
 * `sweepAxis` run instead.
 *
 * Contract for a backend: write the landing point to `out`; allocate nothing per call; derive
 * everything from the arguments (no clock, no unseeded randomness); keep `index` out of any
 * outcome-affecting ordering.
 */

import type { Bounds } from "./bounds";
import type { SlideOut } from "./slide";
import type { RegionGeometry } from "./solids";

export interface EnemyMoveBackend {
  /** Resolve an enemy step: obstacles and solid props block it, a platform's side does not (D-529). */
  move(
    index: number,
    region: RegionGeometry,
    bounds: Bounds,
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    radius: number,
    height: number,
    out: SlideOut,
  ): void;
  /** Resolve a boss step: obstacles, solid props and platform sides block it. */
  moveBoss(
    region: RegionGeometry,
    bounds: Bounds,
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    radius: number,
    height: number,
    out: SlideOut,
  ): void;
  /**
   * Whether a boss capsule swept from `(x, z)` by `(mx, mz)` meets a blocker before `fraction` of
   * the way (R-12.15's feeler). The arena edge alone does not count.
   */
  bossFeelerBlocked(
    region: RegionGeometry,
    bounds: Bounds,
    x: number,
    z: number,
    mx: number,
    mz: number,
    radius: number,
    height: number,
    fraction: number,
  ): boolean;
}

let active: EnemyMoveBackend | null = null;

/** Install a backend, or `null` for the stock path. Process-wide; a test that wants the stock path installs `null` and restores. */
export function setEnemyMoveBackend(backend: EnemyMoveBackend | null): void {
  active = backend;
}

/** The installed backend, or `null` for the stock path. */
export function enemyMoveBackend(): EnemyMoveBackend | null {
  return active;
}
