/**
 * `sim/boss/boss-movement` — a boss's ground movement (`R-12.7`, `06` §9).
 *
 * A boss closes on the player while it is not committed to an attack. The speed is
 * the record's authored `moveSpeedMps` multiplied by `enrageSpeedMult` (`R-12.7`),
 * so an enraged boss covers `ENRAGE_SPEED_MULT` times the ground per tick. The boss
 * stops at its melee reach — the smallest `maxRangeM` among the current phase's
 * moves — so it never walks through the player.
 *
 * Movement is a per-tick step toward the player along the first clear feeler ray (`R-12.15`),
 * swept against the region's obstacles and clamped to the arena so the boss slides along what
 * blocks it (no pathfinding, `R-11.4`). It uses only `+ - * /` and one `Math.sqrt`, which is
 * correctly rounded, so the result is identical on every engine (`R-16.3`).
 * Nothing here reads a clock or draws randomness.
 */

import type { FlowField } from "../ai/flow-field";
import { clamp } from "@/core/math";
import { TICKS_PER_SECOND } from "@/core/time";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";
import {
  BOSS_FACE_WALK_FRACTION,
  BOSS_FEELER_COS,
  BOSS_FEELER_COUNT,
  BOSS_FEELER_LENGTH_M,
  BOSS_FEELER_SIN,
  BOSS_STEER_COMMIT_TICKS,
  type BossDef,
} from "@/content/bosses";
import {
  enemyMoveBackend,
  sweepAxis,
  type Bounds,
  type RegionGeometry,
  type SlideOut,
  type SolidSet,
} from "../world";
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
  env?: BossMoveEnv,
  flow?: FlowField,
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
  transform.setFacing(slot, nx, nz);
  // D-672: a boss whose target hides behind a big solid walks the flow field's way round it,
  // still facing the target.
  let mx = nx;
  let mz = nz;
  if (
    env !== undefined &&
    flow !== undefined &&
    distance > BOSS_FLOW_MIN_DISTANCE_M &&
    flow.leadsTo(targetX, targetZ) &&
    flow.lineBlocked(positionScratch.x, positionScratch.z, targetX, targetZ) &&
    flow.direction(positionScratch.x, positionScratch.z, flowScratch)
  ) {
    mx = flowScratch.x;
    mz = flowScratch.z;
  }
  if (env === undefined) {
    transform.moveTo(slot, positionScratch.x + nx * step, positionScratch.z + nz * step);
    return step;
  }
  return slideStep(
    transform,
    fsm,
    room,
    slot,
    def.capsule.radius,
    def.capsule.height,
    mx,
    mz,
    step,
    env,
  );
}

/** Inside this distance to its target a boss never follows the flow field, metres. */
const BOSS_FLOW_MIN_DISTANCE_M = 30;
const flowScratch = { x: 0, z: 0 };

/**
 * Turn the boss toward `(targetX, targetZ)` while it winds a move up. It tracks the player
 * through the first half of the wind-up and holds its aim through the second half, so a player
 * who moves late has left the shape the boss is about to strike. Does nothing outside a wind-up.
 */
export function aimBossDuringWindup(
  transform: BossTransformView,
  slot: number,
  fsm: BossFsmState,
  targetX: number,
  targetZ: number,
): void {
  if (fsm.state !== "ACTIVE" || fsm.movePhase !== "windup") return;
  if (fsm.moveTicksLeft * 2 <= fsm.moveTicksTotal) return;
  if (!transform.xzOf(slot, positionScratch)) return;
  const dx = targetX - positionScratch.x;
  const dz = targetZ - positionScratch.z;
  const distance = Math.sqrt(dx * dx + dz * dz);
  if (!(distance > 0)) return;
  transform.setFacing(slot, dx / distance, dz / distance);
}

/** The static geometry a walking boss collides with (`R-2.4`, `R-2.9`). */
export interface BossMoveEnv {
  readonly solids: SolidSet;
  readonly bounds: Bounds;
  /**
   * The region record the solids derive from. With it and an installed move backend, a step and a
   * feeler resolve in the engine's world; without it (a pure-function fixture) they resolve on the
   * stock sweep.
   */
  readonly region?: RegionGeometry;
}

/** How far one probe step along a wall is, metres. */
const PROBE_STEP_M = 0.25;

/** The most probe steps along a wall before a side is given up as a dead end. */
const PROBE_STEPS_MAX = 80;

/** A straight step this fraction of its length counts as free of the face. */
const FREE_FRACTION = 0.999;

/** A step along a face counts as progress when it covers this fraction of its length (`R-12.15`). */
const WALK_FRACTION = BOSS_FACE_WALK_FRACTION;

const candidateScratch = { x: 0, z: 0 };
const probeScratch = { x: 0, z: 0 };
const slideScratch: SlideOut = { x: 0, z: 0 };

/**
 * Move `step` metres along the unit direction `(nx, nz)`, swept against the obstacles axis by
 * axis and clamped to the arena by the capsule radius, so the boss slides along a wall and
 * stops at an obstacle's face.
 *
 * The step goes along the first clear feeler ray (`R-12.15`, {@link pickFeeler}). When every
 * ray is blocked the boss walks along the face toward its committed side, or, with none, the
 * side that needs fewer probe steps to reach a spot where the straight step is free again
 * (a tie goes left, a dead end counts as unreachable); a side whose way along the face is
 * blocked too gives way to the other, and with both blocked the boss slides straight.
 * Returns the metres moved.
 */
function slideStep(
  transform: BossTransformView,
  fsm: BossFsmState,
  room: number,
  slot: number,
  radius: number,
  heightM: number,
  nx: number,
  nz: number,
  step: number,
  env: BossMoveEnv,
): number {
  const startX = positionScratch.x;
  const startZ = positionScratch.z;
  const ray = pickFeeler(fsm, room, startX, startZ, nx, nz, radius, heightM, env);
  if (ray >= 0) {
    const c = BOSS_FEELER_COS[ray]!;
    const sn = BOSS_FEELER_SIN[ray]!;
    const dx = nx * c - nz * sn;
    const dz = nx * sn + nz * c;
    sweepCandidate(startX, startZ, dx * step, dz * step, radius, heightM, env);
    const moved = distanceBetween(candidateScratch.x, candidateScratch.z, startX, startZ);
    if (!(moved > 0)) return 0;
    transform.moveTo(slot, candidateScratch.x, candidateScratch.z);
    return moved;
  }
  // Every feeler is blocked: the boss is at a face. It walks along the face toward the side it
  // committed to, or the side with the shorter way round when it has none.
  let side = fsm.steerTicksLeft > 0 ? fsm.steerSide : 0;
  if (side === 0) {
    const leftCost = stepsAroundFace(startX, startZ, -nz, nx, nx, nz, step, radius, heightM, env);
    const rightCost = stepsAroundFace(startX, startZ, nz, -nx, nx, nz, step, radius, heightM, env);
    if (leftCost < Infinity || rightCost < Infinity) side = leftCost <= rightCost ? 1 : -1;
  }
  // A side whose way along the face is also blocked (a concave corner) gives way to the other,
  // and when both are blocked the boss slides straight.
  let bestX = startX;
  let bestZ = startZ;
  let walked = false;
  for (let attempt = 0; attempt < 2 && side !== 0 && !walked; attempt += 1) {
    sweepCandidate(startX, startZ, -nz * side * step, nx * side * step, radius, heightM, env);
    if (
      distanceBetween(candidateScratch.x, candidateScratch.z, startX, startZ) >=
      step * WALK_FRACTION
    ) {
      bestX = candidateScratch.x;
      bestZ = candidateScratch.z;
      walked = true;
      fsm.steerSide = side;
      fsm.steerTicksLeft = BOSS_STEER_COMMIT_TICKS;
    } else {
      side = -side;
    }
  }
  if (!walked) {
    sweepCandidate(startX, startZ, nx * step, nz * step, radius, heightM, env);
    bestX = candidateScratch.x;
    bestZ = candidateScratch.z;
  }
  const moved = distanceBetween(bestX, bestZ, startX, startZ);
  if (!(moved > 0)) return 0;
  transform.moveTo(slot, bestX, bestZ);
  return moved;
}

/**
 * `R-12.15` — the feeler ray to walk, or `-1` when every ray is blocked. Each ray sweeps the
 * capsule {@link BOSS_FEELER_LENGTH_M} along its direction and is clear when it covers the
 * whole length. The first clear ray in ascending index wins, which is the one closest to the
 * target's heading. While a commitment runs, only rays on its side are tried, so the boss
 * does not flip sides each tick. The memory is updated here.
 */
function pickFeeler(
  fsm: BossFsmState,
  reachM: number,
  sx: number,
  sz: number,
  nx: number,
  nz: number,
  radius: number,
  heightM: number,
  env: BossMoveEnv,
): number {
  const side = fsm.steerTicksLeft > 0 ? fsm.steerSide : 0;
  // A ray never looks past the spot where the boss stops: a solid behind the player is not in the way.
  const len = reachM < BOSS_FEELER_LENGTH_M ? reachM : BOSS_FEELER_LENGTH_M;
  let chosen = -1;
  for (let pass = side === 0 ? 1 : 0; pass < (side === 0 ? 2 : 1) && chosen < 0; pass += 1) {
    for (let i = 0; i < BOSS_FEELER_COUNT; i += 1) {
      const raySide = i === 0 ? 0 : i % 2 === 1 ? 1 : -1;
      if (pass === 0 && raySide !== side) continue;
      const c = BOSS_FEELER_COS[i]!;
      const sn = BOSS_FEELER_SIN[i]!;
      // A ray the arena edge alone shortens is clear: only solids block a feeler.
      const b = env.bounds;
      const wantX = clamp(sx + (nx * c - nz * sn) * len, b.minX + radius, b.maxX - radius);
      const wantZ = clamp(sz + (nx * sn + nz * c) * len, b.minZ + radius, b.maxZ - radius);
      if (feelerClear(sx, sz, wantX, wantZ, len, radius, heightM, env)) {
        chosen = i;
        break;
      }
    }
  }
  if (chosen >= 0) {
    // A running commitment only counts down; the tick it ends the boss tries ray 0 again.
    if (side !== 0) {
      fsm.steerTicksLeft -= 1;
      if (fsm.steerTicksLeft === 0) fsm.steerSide = 0;
    } else if (chosen > 0) {
      fsm.steerSide = chosen % 2 === 1 ? 1 : -1;
      fsm.steerTicksLeft = BOSS_STEER_COMMIT_TICKS;
    }
  }
  return chosen;
}

/**
 * The number of {@link PROBE_STEP_M} steps along `(sideX, sideZ)` from `(fromX, fromZ)` until a
 * straight step of `step` metres along `(nx, nz)` is free, or `Infinity`
 * when the wall or an obstacle ends that way first.
 */
function stepsAroundFace(
  fromX: number,
  fromZ: number,
  sideX: number,
  sideZ: number,
  nx: number,
  nz: number,
  step: number,
  radius: number,
  heightM: number,
  env: BossMoveEnv,
): number {
  probeScratch.x = fromX;
  probeScratch.z = fromZ;
  for (let k = 1; k <= PROBE_STEPS_MAX; k += 1) {
    const beforeX = probeScratch.x;
    const beforeZ = probeScratch.z;
    sweepCandidate(
      beforeX,
      beforeZ,
      sideX * PROBE_STEP_M,
      sideZ * PROBE_STEP_M,
      radius,
      heightM,
      env,
    );
    if (distanceBetween(candidateScratch.x, candidateScratch.z, beforeX, beforeZ) < 1e-9) {
      return Infinity;
    }
    probeScratch.x = candidateScratch.x;
    probeScratch.z = candidateScratch.z;
    sweepCandidate(probeScratch.x, probeScratch.z, nx * step, nz * step, radius, heightM, env);
    if (
      distanceBetween(candidateScratch.x, candidateScratch.z, probeScratch.x, probeScratch.z) >=
      step * FREE_FRACTION
    ) {
      return k;
    }
  }
  return Infinity;
}

/**
 * Whether the capsule can walk from `(sx, sz)` to the feeler's end `(wantX, wantZ)`, the whole
 * length (R-12.15). In the engine's world the feeler is a capsule shape cast that is clear when no
 * blocker lies within the first `FREE_FRACTION` of the way; on the stock sweep it is clear when the
 * slide lands within a thousandth of the length of the end.
 */
function feelerClear(
  sx: number,
  sz: number,
  wantX: number,
  wantZ: number,
  len: number,
  radius: number,
  heightM: number,
  env: BossMoveEnv,
): boolean {
  const backend = env.region === undefined ? null : enemyMoveBackend();
  if (backend !== null) {
    return !backend.bossFeelerBlocked(
      env.region!,
      env.bounds,
      sx,
      sz,
      wantX - sx,
      wantZ - sz,
      radius,
      heightM,
      FREE_FRACTION,
    );
  }
  sweepCandidate(sx, sz, wantX - sx, wantZ - sz, radius, heightM, env);
  return (
    distanceBetween(candidateScratch.x, candidateScratch.z, wantX, wantZ) <=
    len * (1 - FREE_FRACTION)
  );
}

function distanceBetween(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx;
  const dz = az - bz;
  return Math.sqrt(dx * dx + dz * dz);
}

/** The position `(sx, sz)` reaches moving `(mx, mz)`, written to {@link candidateScratch}. */
function sweepCandidate(
  sx: number,
  sz: number,
  mx: number,
  mz: number,
  radius: number,
  heightM: number,
  env: BossMoveEnv,
): void {
  const backend = env.region === undefined ? null : enemyMoveBackend();
  if (backend !== null) {
    backend.moveBoss(
      env.region!,
      env.bounds,
      sx,
      sz,
      sx + mx,
      sz + mz,
      radius,
      heightM,
      slideScratch,
    );
    candidateScratch.x = slideScratch.x;
    candidateScratch.z = slideScratch.z;
    return;
  }
  const newX = sweepAxis(
    env.solids,
    "x",
    sx,
    sz,
    BOSS_FEET_Y,
    mx,
    radius,
    heightM,
    MAX_STEP_HEIGHT_M,
  );
  const newZ = sweepAxis(
    env.solids,
    "z",
    sz,
    newX,
    BOSS_FEET_Y,
    mz,
    radius,
    heightM,
    MAX_STEP_HEIGHT_M,
  );
  const b = env.bounds;
  candidateScratch.x = clamp(newX, b.minX + radius, b.maxX - radius);
  candidateScratch.z = clamp(newZ, b.minZ + radius, b.maxZ - radius);
}

/** A boss walks the arena floor: its capsule's feet are at height `0`. */
const BOSS_FEET_Y = 0;

/**
 * D-685: slide the boss `(mx, mz)` metres from where it stands, swept against the arena's solids
 * and the bounds (a dash). Returns the metres moved; `0` when it has no row.
 */
export function slideBossBy(
  transform: BossTransformView,
  slot: number,
  def: BossDef,
  mx: number,
  mz: number,
  env: BossMoveEnv | undefined,
): number {
  if (!transform.xzOf(slot, positionScratch)) return 0;
  const sx = positionScratch.x;
  const sz = positionScratch.z;
  if (env === undefined) {
    transform.moveTo(slot, sx + mx, sz + mz);
    return Math.sqrt(mx * mx + mz * mz);
  }
  sweepCandidate(sx, sz, mx, mz, def.capsule.radius, def.capsule.height, env);
  const moved = distanceBetween(candidateScratch.x, candidateScratch.z, sx, sz);
  if (moved > 0) transform.moveTo(slot, candidateScratch.x, candidateScratch.z);
  return moved;
}

/**
 * D-685: where the boss would land if it moved `(mx, mz)` from where it stands, written to `out`:
 * the swept point, so a leap never marks a spot inside a solid or outside the arena. The boss is
 * not moved. `false` when it has no row.
 */
export function reachableLanding(
  transform: BossTransformView,
  slot: number,
  def: BossDef,
  mx: number,
  mz: number,
  env: BossMoveEnv | undefined,
  out: { x: number; z: number },
): boolean {
  if (!transform.xzOf(slot, positionScratch)) return false;
  const sx = positionScratch.x;
  const sz = positionScratch.z;
  if (env === undefined) {
    out.x = sx + mx;
    out.z = sz + mz;
    return true;
  }
  sweepCandidate(sx, sz, mx, mz, def.capsule.radius, def.capsule.height, env);
  out.x = candidateScratch.x;
  out.z = candidateScratch.z;
  return true;
}
