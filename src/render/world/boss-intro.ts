/**
 * `render/world/boss-intro` — the pure decisions behind boss framing (`R-4.6`, `R-12.9`).
 * L4, headless. The intro's length is the sim's: it publishes `ticksTotal` already halved
 * under `reduceMotion` (`R-12.9`), and the camera frames the boss while the published intro
 * has ticks left (`ticksLeft > 0`), so the framing lasts exactly `BOSS_INTRO_S` (halved
 * under `reduceMotion`). Under `reduceMotion` the camera does not move for it (`R-4.6`, `09` §5.5).
 */

import type { WorldBossIntro, WorldFrame } from "./types";

/** Whether the camera frames the boss this frame. */
export function bossFramingActive(
  intro: Readonly<Pick<WorldBossIntro, "ticksLeft" | "ticksTotal">> | undefined,
  reduceMotion: boolean,
): boolean {
  return intro !== undefined && intro.ticksLeft > 0 && !reduceMotion;
}

/** A horizontal position, written in place. */
export interface PlanarPoint {
  x: number;
  z: number;
}

/**
 * Write into `out` the position of the entity packed with `handle` in `frame` and return
 * `true`; return `false` when no row carries it. A linear scan of the packed rows, no allocation.
 */
export function findEntityPosition(
  frame: Pick<WorldFrame, "entities" | "entityHandles">,
  handle: number,
  out: PlanarPoint,
): boolean {
  const handles = frame.entityHandles;
  for (let i = 0; i < handles.length; i += 1) {
    if (handles[i] === handle) {
      out.x = frame.entities[i * 7 + 1]!;
      out.z = frame.entities[i * 7 + 3]!;
      return true;
    }
  }
  return false;
}
