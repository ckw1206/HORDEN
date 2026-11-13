/**
 * `render/world/types` — what the world reads from a `RenderSnapshot`. L4, types only.
 *
 * These fields extend the snapshot the sim publishes. They are optional here, so a snapshot
 * that lacks them draws region 1 with no portal, no telegraphs and no boss framing; once the
 * publisher carries them under these names and types, a `RenderSnapshot` is a `WorldFrame`
 * with no cast.
 */

import type { RenderSnapshot } from "@/core/contracts";

/** The portal: its position and its charge (`R-1.9`, `R-13.4`). */
export interface WorldPortal {
  x: number;
  y: number;
  z: number;
  /** Ticks the player has stood inside the radius; zero outside it. */
  chargeTicks: number;
  chargeTicksMax: number;
}

/** The boss intro's clock (`R-12.9`), in ticks; the intro runs while `ticksLeft` is above zero. */
export interface WorldBossIntro {
  ticksLeft: number;
  ticksTotal: number;
}

/** The snapshot fields the world adds to `RenderSnapshot`. */
export interface WorldSnapshotFields {
  /** The current region, 1-based (`RegionDef.regionIndex`). */
  readonly regionIndex?: number;
  readonly portal?: Readonly<WorldPortal>;
  /** Whether a portal is live this frame (`R-1.9`); a frame without the flag shows none. */
  readonly portalLive?: boolean;
  /**
   * Packed telegraph circles, `TELEGRAPH_ROW_FLOATS` per row, `[x, z, radius, startTick,
   * endTick]`, in `[0, telegraphCount)` (`09` §8.1: progress is read from ticks).
   */
  readonly telegraphs?: Float32Array;
  readonly telegraphCount?: number;
  readonly bossIntro?: Readonly<WorldBossIntro>;
}

/** A snapshot with the world's fields. */
export type WorldFrame = Readonly<RenderSnapshot> & WorldSnapshotFields;
