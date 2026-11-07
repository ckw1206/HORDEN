/**
 * `sim/boss/boss-movement` — a boss's ground movement (`R-12.7`, `06` §9).
 *
 * A boss closes on the player while it is not committed to an attack. The speed is
 * the record's authored `moveSpeedMps` multiplied by `enrageSpeedMult` (`R-12.7`),
 * so an enraged boss covers `ENRAGE_SPEED_MULT` times the ground per tick. The boss
 * stops at its melee reach — the smallest `maxRangeM` among the current phase's
 * moves — so it never walks through the player.
 *
 * Movement is a plain per-tick step along the straight line to the player (no
 * pathfinding, `R-11.4`). It uses only `+ - * /` and one `Math.sqrt`, which is
 * correctly rounded, so the result is identical on every engine (`R-16.3`).
 * Nothing here reads a clock or draws randomness.
 */

import { TICKS_PER_SECOND } from "@/core/time";
import type { BossDef } from "@/content/bosses";
import { enrageSpeedMult, phaseAt, type BossFsmState } from "./boss-fsm";

/** The slice of the `Transform` store a boss mover needs. */
export interface BossTransformView {
  xzOf(index: number, out: { x: number; z: number }): boolean;
  moveTo(index: number, x: number, z: number): void;
  setFacing(index: number, facingX: number, facingZ: number): void;
}

/** The boss's melee reach in the current phase: its smallest move `maxRangeM`. */
export function stopDistanceFor(def: BossDef, phaseIndex: number): number {
  const phase = phaseAt(def, phaseIndex);
  if (phase === undefined || phase.moves.length === 0) return 0;
  let reach = phase.moves[0]!.maxRangeM;
  for (let i = 1; i < phase.moves.length; i += 1) {
    const range = phase.moves[i]!.maxRangeM;
    if (range < reach) reach = range;
  }
  return reach;
}

/** Metres a boss covers in `dtTicks` ticks under its enrage flag (`R-12.7`). */
export function bossStepMetres(def: BossDef, enraged: boolean, dtTicks: number): number {
  return (def.moveSpeedMps * enrageSpeedMult(enraged) * dtTicks) / TICKS_PER_SECOND;
}

/** Whether the boss may walk this tick: acting, and not mid-attack. */
export function canBossWalk(fsm: BossFsmState): boolean {
  if (fsm.state !== "ACTIVE") return false;
  return fsm.movePhase === "none" || fsm.movePhase === "recovery";
}

/** Reused position scratch; fully rewritten before every read. */
const positionScratch = { x: 0, z: 0 };

/**
 * Step the boss at `slot` toward `(targetX, targetZ)`. Returns the metres moved,
 * `0` when it holds position (committed, not active, already in reach, or no row).
 */
export function stepBossMovement(
  transform: BossTransformView,
  slot: number,
  def: BossDef,
  fsm: BossFsmState,
  targetX: number,
  targetZ: number,
  dtTicks: number,
): number {
  if (!canBossWalk(fsm)) return 0;
  if (!transform.xzOf(slot, positionScratch)) return 0;
  const dx = targetX - positionScratch.x;
  const dz = targetZ - positionScratch.z;
  const distance = Math.sqrt(dx * dx + dz * dz);
  const reach = stopDistanceFor(def, fsm.phaseIndex);
  if (!(distance > reach)) return 0;

  const room = distance - reach;
  const wanted = bossStepMetres(def, fsm.enraged, dtTicks);
  const step = wanted < room ? wanted : room;
  const nx = dx / distance;
  const nz = dz / distance;
  transform.moveTo(slot, positionScratch.x + nx * step, positionScratch.z + nz * step);
  transform.setFacing(slot, nx, nz);
  return step;
}
