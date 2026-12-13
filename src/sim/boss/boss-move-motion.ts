/**
 * `sim/boss/boss-move-motion` — the boss moves that carry the boss's body (D-685): a `dash`
 * (Bull Rush, Shadow Rush) and a `leap` (Verdant Leap, Heartfall).
 *
 * A shape move (`boss-move-behaviours`) is tested once on its first active tick, with the boss
 * rooted. These two move the boss through the whole active window, so their damage lands where
 * and when the body does:
 *
 * - A **dash** runs `travelM` along the facing the boss locked through the wind-up (the aim
 *   tracks the player through the first half of the wind-up and holds through the second, like
 *   every other move). Each tick the boss slides one step along it, swept against the arena's
 *   solids, and a player the swept step touches is hit once.
 * - A **leap** marks a landing point through the first 40% of the wind-up (the player's position,
 *   at most `travelM` away and swept to a reachable spot), holds it for the last 60%, then
 *   crosses to it in a straight line over the active window and slams a circle of `reachM` the
 *   tick it lands. The telegraph draws that circle at the marked point.
 *
 * Both are telegraphed for the whole wind-up (`R-12.6`, `06` §10.4), heavy, and stun on a hit
 * (`R-8.12`). Nothing here reads a clock or draws a random number, so the motion is a function of
 * the tick, the boss's position and facing and the player's position at the lock; the state lives
 * on the encounter, is rewritten by every move and is not hashed (the position it moves is).
 *
 * The move kind is dispatched through {@link BOSS_MOTIONS}, a `kind`-keyed table, so nothing
 * compares a move or boss id and a third moving shape is one row (`AGENTS.md` §3).
 */

import { PLAYER_CAPSULE_RADIUS_M } from "@/content/player";
import { bossMoveEffectFor, type BossMoveEffectDef, type BossMoveKind } from "@/content/bosses";
import type { BossMoveDef } from "@/content/bosses";
import type { EntityHandle } from "@/core/ecs";
import type { Sim } from "../bootstrap";
import { LIVING_PLAYER_SCRATCH, collectLivingPlayers, coPlayerCount } from "../player";
import { bossMoveDamage, damagePlayerWithMove } from "./boss-move-behaviours";
import { goddessAimPoint, hurtGoddessBySkill } from "../defense/pull";
import { createMotionState, type BossEncounter, type BossMotionState } from "./boss-encounter";
import { phaseAt } from "./boss-fsm";
import {
  reachableLanding,
  slideBossBy,
  type BossMoveEnv,
  type BossTransformView,
} from "./boss-movement";

/** What a moving move needs from the system, passed by one reused object. */
interface MotionCtx {
  sim: Sim;
  encounter: BossEncounter;
  bossHandle: EntityHandle;
  transform: BossTransformView;
  slot: number;
  env: BossMoveEnv | undefined;
  effect: BossMoveEffectDef;
  state: BossMotionState;
}

/** The three moments of one moving move, one row per kind. */
interface MotionBehaviour {
  /** The first active tick: lock the line or the landing and set the step. */
  begin(ctx: MotionCtx, activeTicks: number): void;
  /** Each active tick, including the first: move the body and hit what it touches. */
  step(ctx: MotionCtx): void;
  /** The tick the active window has closed: land, slam. */
  end(ctx: MotionCtx): void;
}

const positionScratch = { x: 0, z: 0 };
const landScratch = { x: 0, z: 0 };
const goddessPoint = { x: 0, z: 0 };
/** The handle value of the goddess in a motion's target list (no entity has it). */
const GODDESS_TARGET = -1;

/** The living players a motion tests, filled once per call; `x`, `z` and the handle. */
const targets: { x: number; z: number; handle: number }[] = [];

function collectTargets(ctx: MotionCtx): number {
  const run = ctx.sim.world.progression;
  const coop = coPlayerCount(run) > 0;
  const total = coop ? collectLivingPlayers(ctx.sim.world, ctx.encounter.playerHandle) : 1;
  while (targets.length < total) targets.push({ x: 0, z: 0, handle: 0 });
  for (let i = 0; i < total; i += 1) {
    const t = targets[i]!;
    if (coop) {
      const view = LIVING_PLAYER_SCRATCH[i]!;
      t.x = view.x;
      t.z = view.z;
      t.handle = view.handle;
    } else {
      t.x = run.playerX;
      t.z = run.playerZ;
      t.handle = ctx.encounter.playerHandle;
    }
  }
  // D-686: in a defense run the goddess's body is one more target, after the players.
  if (
    ctx.sim.defense !== undefined &&
    ctx.transform.xzOf(ctx.slot, positionScratch) &&
    goddessAimPoint(ctx.sim.world, positionScratch.x, positionScratch.z, goddessPoint)
  ) {
    while (targets.length < total + 1) targets.push({ x: 0, z: 0, handle: 0 });
    const g = targets[total]!;
    g.x = goddessPoint.x;
    g.z = goddessPoint.z;
    g.handle = GODDESS_TARGET;
    return total + 1;
  }
  return total;
}

function hit(ctx: MotionCtx, target: (typeof targets)[number], bit: number): void {
  ctx.state.hitMask |= 1 << bit;
  if (target.handle === GODDESS_TARGET) {
    hurtGoddessBySkill(
      ctx.sim.world,
      bossMoveDamage(ctx.effect, ctx.encounter.def.baseDamage, ctx.encounter.difficulty),
    );
    return;
  }
  damagePlayerWithMove(
    ctx.sim,
    ctx.encounter,
    ctx.bossHandle,
    ctx.effect,
    target.handle as EntityHandle,
    ctx.state.heavy,
  );
}

const DASH: MotionBehaviour = {
  begin(ctx, activeTicks): void {
    const s = ctx.state;
    const row = facingOf(ctx);
    s.dirX = row.x;
    s.dirZ = row.z;
    s.stepM = activeTicks > 0 ? (ctx.effect.travelM ?? 0) / activeTicks : 0;
  },
  step(ctx): void {
    const s = ctx.state;
    if (!ctx.transform.xzOf(ctx.slot, positionScratch)) return;
    const prevX = positionScratch.x;
    const prevZ = positionScratch.z;
    const moved = slideBossBy(
      ctx.transform,
      ctx.slot,
      ctx.encounter.def,
      s.dirX * s.stepM,
      s.dirZ * s.stepM,
      ctx.env,
    );
    const half = ctx.effect.widthM / 2 + PLAYER_CAPSULE_RADIUS_M;
    const total = collectTargets(ctx);
    for (let i = 0; i < total && i < 30; i += 1) {
      if ((s.hitMask & (1 << i)) !== 0) continue;
      const t = targets[i]!;
      let along = (t.x - prevX) * s.dirX + (t.z - prevZ) * s.dirZ;
      if (along < 0) along = 0;
      if (along > moved) along = moved;
      const dx = t.x - (prevX + s.dirX * along);
      const dz = t.z - (prevZ + s.dirZ * along);
      if (dx * dx + dz * dz <= half * half) hit(ctx, t, i);
    }
  },
  end(): void {
    // The dash ends where the last step left the boss.
  },
};

const LEAP: MotionBehaviour = {
  begin(ctx, activeTicks): void {
    const s = ctx.state;
    if (!ctx.transform.xzOf(ctx.slot, positionScratch)) return;
    s.startX = positionScratch.x;
    s.startZ = positionScratch.z;
    if (!s.hasLand) {
      // A leap whose aim was never marked (a restored encounter) jumps half its reach along the facing.
      const f = facingOf(ctx);
      s.landX = s.startX + f.x * (ctx.effect.travelM ?? 0) * 0.5;
      s.landZ = s.startZ + f.z * (ctx.effect.travelM ?? 0) * 0.5;
      s.hasLand = true;
    }
    s.step = 0;
    s.stepsTotal = activeTicks > 0 ? activeTicks : 1;
  },
  step(ctx): void {
    const s = ctx.state;
    if (s.step >= s.stepsTotal) return;
    s.step += 1;
    const t = s.step / s.stepsTotal;
    ctx.transform.moveTo(
      ctx.slot,
      s.startX + (s.landX - s.startX) * t,
      s.startZ + (s.landZ - s.startZ) * t,
    );
  },
  end(ctx): void {
    // The landing: a circle about where the boss came down.
    if (!ctx.transform.xzOf(ctx.slot, positionScratch)) return;
    const reach = ctx.effect.reachM + PLAYER_CAPSULE_RADIUS_M;
    const total = collectTargets(ctx);
    for (let i = 0; i < total && i < 30; i += 1) {
      const t = targets[i]!;
      const dx = t.x - positionScratch.x;
      const dz = t.z - positionScratch.z;
      if (dx * dx + dz * dz <= reach * reach) hit(ctx, t, i);
    }
  },
};

/** The moving shapes, by kind. Only looked up, never iterated. */
export const BOSS_MOTIONS: ReadonlyMap<BossMoveKind, MotionBehaviour> = new Map<
  BossMoveKind,
  MotionBehaviour
>([
  ["dash", DASH],
  ["leap", LEAP],
]);

const ctxScratch: MotionCtx = {
  sim: undefined as unknown as Sim,
  encounter: undefined as unknown as BossEncounter,
  bossHandle: 0 as EntityHandle,
  transform: undefined as unknown as BossTransformView,
  slot: 0,
  env: undefined,
  effect: undefined as unknown as BossMoveEffectDef,
  state: undefined as unknown as BossMotionState,
};

const facingScratch = { x: 0, z: 0 };

/** The boss's locked facing as a unit vector; `(0, 1)` when it has none. */
function facingOf(ctx: MotionCtx): { x: number; z: number } {
  const row = (
    ctx.transform as unknown as {
      get(index: number): { facingX: number; facingZ: number } | undefined;
    }
  ).get(ctx.slot);
  facingScratch.x = 0;
  facingScratch.z = 1;
  if (row !== undefined) {
    const len = Math.sqrt(row.facingX * row.facingX + row.facingZ * row.facingZ);
    if (len > 0) {
      facingScratch.x = row.facingX / len;
      facingScratch.z = row.facingZ / len;
    }
  }
  return facingScratch;
}

/** The move in flight, from the encounter's FSM. */
function currentMove(encounter: BossEncounter): BossMoveDef | undefined {
  const { def, fsm } = encounter;
  const phase = phaseAt(def, fsm.phaseIndex);
  if (phase === undefined || fsm.currentMoveId === null) return undefined;
  for (let i = 0; i < phase.moves.length; i += 1) {
    if (phase.moves[i]!.id === fsm.currentMoveId) return phase.moves[i];
  }
  return undefined;
}

/** The encounter's motion state, created on first use. */
export function motionOf(encounter: BossEncounter): BossMotionState {
  if (encounter.motion === undefined) encounter.motion = createMotionState();
  return encounter.motion;
}

/**
 * Through the first 40% of a wind-up, mark where a leap will land: the player's position, at most
 * the move's `travelM` away, swept to a reachable spot. The last 60% holds the mark, so a
 * player who moves late is not where the boss comes down. A move that does not land away from the
 * boss marks nothing.
 */
export function trackBossLanding(
  encounter: BossEncounter,
  transform: BossTransformView,
  slot: number,
  env: BossMoveEnv | undefined,
  targetX: number,
  targetZ: number,
): void {
  const fsm = encounter.fsm;
  if (fsm.state !== "ACTIVE" || fsm.movePhase !== "windup") return;
  const move = currentMove(encounter);
  const effect = move === undefined ? undefined : bossMoveEffectFor(move.abilityRef);
  if (effect === undefined || effect.landing !== true) return;
  const state = motionOf(encounter);
  // The first call of a move clears the last move's mark.
  if (fsm.moveTicksLeft === fsm.moveTicksTotal) state.hasLand = false;
  if (state.hasLand && fsm.moveTicksLeft * 5 <= fsm.moveTicksTotal * 3) return;
  if (!transform.xzOf(slot, positionScratch)) return;
  let dx = targetX - positionScratch.x;
  let dz = targetZ - positionScratch.z;
  const dist = Math.sqrt(dx * dx + dz * dz);
  const travel = effect.travelM ?? 0;
  if (dist > travel && dist > 0) {
    dx = (dx / dist) * travel;
    dz = (dz / dist) * travel;
  }
  if (!reachableLanding(transform, slot, encounter.def, dx, dz, env, landScratch)) return;
  state.landX = landScratch.x;
  state.landZ = landScratch.z;
  state.hasLand = true;
}

/** The first active tick of the move in flight: start its motion, if it has one. */
export function beginBossMotion(
  sim: Sim,
  encounter: BossEncounter,
  bossHandle: EntityHandle,
  transform: BossTransformView,
  slot: number,
  env: BossMoveEnv | undefined,
  move: BossMoveDef,
): void {
  const effect = bossMoveEffectFor(move.abilityRef);
  const behaviour = effect === undefined ? undefined : BOSS_MOTIONS.get(effect.kind);
  const state = motionOf(encounter);
  state.active = false;
  if (effect === undefined || behaviour === undefined) return;
  state.hitMask = 0;
  state.abilityRef = move.abilityRef;
  state.heavy = move.heavy;
  state.lifts = effect.landing === true;
  fill(sim, encounter, bossHandle, transform, slot, env, effect, state);
  behaviour.begin(ctxScratch, encounter.fsm.moveTicksTotal);
  state.active = true;
}

/**
 * Every tick, after the scheduler: advance the move's body while its active window is open, and
 * close it (the landing slam) the tick the window has passed. A phase change or a death mid-move
 * drops the motion without a landing.
 */
export function stepBossMotion(
  sim: Sim,
  encounter: BossEncounter,
  bossHandle: EntityHandle,
  transform: BossTransformView,
  slot: number,
  env: BossMoveEnv | undefined,
): void {
  const state = encounter.motion;
  if (state === undefined || !state.active) return;
  const fsm = encounter.fsm;
  if (fsm.state !== "ACTIVE") {
    state.active = false;
    return;
  }
  const effect = bossMoveEffectFor(state.abilityRef);
  const behaviour = effect === undefined ? undefined : BOSS_MOTIONS.get(effect.kind);
  if (effect === undefined || behaviour === undefined) {
    state.active = false;
    return;
  }
  fill(sim, encounter, bossHandle, transform, slot, env, effect, state);
  if (fsm.movePhase === "active") {
    behaviour.step(ctxScratch);
    return;
  }
  behaviour.end(ctxScratch);
  state.active = false;
}

function fill(
  sim: Sim,
  encounter: BossEncounter,
  bossHandle: EntityHandle,
  transform: BossTransformView,
  slot: number,
  env: BossMoveEnv | undefined,
  effect: BossMoveEffectDef,
  state: BossMotionState,
): void {
  ctxScratch.sim = sim;
  ctxScratch.encounter = encounter;
  ctxScratch.bossHandle = bossHandle;
  ctxScratch.transform = transform;
  ctxScratch.slot = slot;
  ctxScratch.env = env;
  ctxScratch.effect = effect;
  ctxScratch.state = state;
}

/** How high a boss's leap peaks in the picture, metres; publish-only, the sim stays on the floor. */
export const BOSS_LEAP_PEAK_M = 3.4;

/** The height a leaping boss is drawn above the floor right now, or `0`. */
export function bossLeapLift(encounter: BossEncounter): number {
  const s = encounter.motion;
  if (s === undefined || !s.active || !s.lifts || !(s.stepsTotal > 0)) return 0;
  const t = s.step / s.stepsTotal;
  return 4 * t * (1 - t) * BOSS_LEAP_PEAK_M;
}
