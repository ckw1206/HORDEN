/**
 * `sim/system-scratch` — the per-run scratch and write-side caches of the
 * systems that need one, held on `Sim` so no run state lives at module scope
 * (`02` §2.3: two sims in one process share nothing).
 *
 * None of it is gameplay state and none of it is hashed: every member is either
 * a scratch record fully rewritten before each read, or a cache re-derivable
 * from the world and keyed by what it was derived from. Allocated once per run
 * by `createSim`, never on the hot path (`AGENTS.md` §4).
 */

import type { Vec3 } from "@/core/math";
import type { ElevationVolume } from "./world";
import type { InputEdgeScratch } from "./input-edges";

/** `RunTimer`'s drift-free accumulator (`R-1.15`); see `sim/systems/run-timer`. */
export interface RunClockScratch {
  /** Whole ticks `runTimeS` has accumulated. */
  elapsedTicks: number;
  /** The `runTimeS` value this accumulator last wrote, to detect an outside write. */
  lastWrittenSeconds: number;
}

/** `PlayerMovementSystem`'s scratch vectors and cached surface view (`R-2.5`). */
export interface MovementScratch {
  /** The tick's desired direction. */
  readonly desiredDir: Vec3;
  /** The pre-clamp position. */
  readonly position: Vec3;
  /** The flat elevation view of the current region, rebuilt when the region changes. */
  readonly surface: { floorY: number; readonly elevation: ElevationVolume[] };
  /** The region id `surface` describes, or `null` before the first build. */
  surfaceRegionId: string | null;
}

/** Every system scratch record a run holds. */
export interface SystemScratch {
  readonly runClock: RunClockScratch;
  readonly movement: MovementScratch;
  /** `AbilitySystem`'s ultimate-edge consumption scratch (`sim/input-edges`, R-18.2). */
  readonly inputEdges: InputEdgeScratch;
}

/** Build a fresh {@link SystemScratch}. Called once per run. */
export function createSystemScratch(): SystemScratch {
  return {
    runClock: { elapsedTicks: 0, lastWrittenSeconds: 0 },
    movement: {
      desiredDir: { x: 0, y: 0, z: 0 },
      position: { x: 0, y: 0, z: 0 },
      surface: { floorY: 0, elevation: [] },
      surfaceRegionId: null,
    },
    inputEdges: { lastSeqKey: 0 },
  };
}
