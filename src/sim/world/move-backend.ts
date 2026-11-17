/**
 * `sim/world/move-backend` — the seam between the enemy mover and the static world's collision
 * resolver (`DECISIONS.md` D-527, D-528; `docs/design/research/physics-engine-spike.md` §7).
 *
 * The enemy movement system resolves each enemy's candidate step against the static world. By
 * default that is `slideXZ` over the region's obstacle solids. An installed backend replaces it:
 * the same call, the region record instead of a prebuilt solid set, so a backend can build its own
 * world from the region once. `null` (the default) is the stock path, and a run that never installs
 * a backend is byte-identical to a build without this file.
 *
 * Contract for a backend: write the landing point to `out`; allocate nothing per call; derive
 * everything from the arguments (no clock, no unseeded randomness); keep `index` out of any
 * outcome-affecting ordering.
 */

import type { Bounds } from "./bounds";
import type { SlideOut } from "./slide";
import type { RegionGeometry } from "./solids";

export interface EnemyMoveBackend {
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
}

let active: EnemyMoveBackend | null = null;

/** Install a backend, or `null` to restore the stock slide. Process-wide: a test installs and removes it. */
export function setEnemyMoveBackend(backend: EnemyMoveBackend | null): void {
  active = backend;
}

/** The installed backend, or `null` for the stock slide. */
export function enemyMoveBackend(): EnemyMoveBackend | null {
  return active;
}
