/**
 * `sim/ai/enemy-ai-scratch` — the reusable buffers `EnemyAISystem` writes through
 * on the fixed-timestep path, one set per sim (`02` §2.3: two sims in one process
 * share nothing).
 *
 * **Not gameplay state, and never read across enemies.** Every member is
 * overwritten before it is read, inside the call that reads it: the candidate
 * buffer is refilled by each think, and the vectors are rewritten per enemy.
 * Nothing an enemy steers by on a later tick is kept here — the neighbours each
 * enemy's think found are stored on its own AI record
 * (`EnemyAiRecord.neighbours`), which `R-16.5` hashes.
 *
 * Held on `Sim` (built once by `createSim`) rather than at module scope, so a
 * second sim stepped in the same process cannot observe the first one's
 * buffers. This module imports no `bootstrap`, so `bootstrap` can build it
 * without an `IR-8` cycle.
 */

import type { Vec3 } from "@/core/math";
import { createCandidateBuffer, type CandidateBuffer } from "../spatial";
import type { SlideOut } from "../world";
import { BOSS_NAV_CLEARANCE_M, FlowField } from "./flow-field";
import type { BehaviourInput, Neighbour } from "./behaviours/behaviour";
import type { EnemyAiRecord } from "./enemy-ai-core";
import { DEFAULT_STEER_WEIGHTS, type MutableSteerInput, type MutableSteerResult } from "./steering";

/** {@link BehaviourInput} with its fields writable, for the one reused input object. */
export type MutableBehaviourInput = {
  -readonly [K in keyof BehaviourInput]: BehaviourInput[K];
};

/** The per-sim scratch of `EnemyAISystem`. */
export interface EnemyAiScratch {
  /** The `R-2.10` neighbour query's candidate buffer, refilled per think. */
  readonly candidates: CandidateBuffer;
  /** The behaviour input handed to `think`, rewritten per think. */
  readonly input: MutableBehaviourInput;
  /** `input.selfPos`. */
  readonly selfPos: Vec3;
  /** `input.selfVel`. */
  readonly selfVel: Vec3;
  /**
   * `input.playerPos`: the player's position read once per tick, which `EnemyAISystem` resets
   * before each think and replaces with a guardian's for a taunted enemy (`DECISIONS.md` D-453).
   */
  readonly playerPos: Vec3;
  /** The steering input, rewritten per enemy per tick. */
  readonly steerInput: MutableSteerInput;
  /** The steering result, rewritten per enemy per tick. */
  readonly steerResult: MutableSteerResult;
  /** The separation sum, rewritten per enemy per tick. */
  readonly separation: Vec3;
  /** The unstick nudge velocity, rewritten per enemy per tick. */
  readonly nudge: Vec3;
  /** The commit-gated desired direction, rewritten per enemy per tick. */
  readonly desired: { x: number; z: number };
  /** The slide mover's landing point (`R-3.10`), rewritten per enemy per tick. */
  readonly slideOut: SlideOut;
  /** The avoidance tangent output of the think-tick probe, rewritten per think. */
  readonly probeTangent: Vec3;
  /** The coarse flow field blocked enemies follow around big solids (D-672). */
  readonly flow: FlowField;
  /** The same field grown for the widest boss body, which the boss walk follows (D-694). */
  readonly bossFlow: FlowField;
  /** The flow direction at one enemy, rewritten per think. */
  readonly flowDir: { x: number; z: number };
}

/** An empty neighbour list for the input before its first think. */
const NO_NEIGHBOURS: readonly Neighbour[] = Object.freeze([]);

/** Build one sim's scratch. Called once per run, by `createSim`. */
export function createEnemyAiScratch(): EnemyAiScratch {
  const selfPos: Vec3 = { x: 0, y: 0, z: 0 };
  const selfVel: Vec3 = { x: 0, y: 0, z: 0 };
  const playerPos: Vec3 = { x: 0, y: 0, z: 0 };
  return {
    candidates: createCandidateBuffer(),
    flow: new FlowField(),
    bossFlow: new FlowField(BOSS_NAV_CLEARANCE_M),
    flowDir: { x: 0, z: 0 },
    input: {
      tick: 0,
      selfPos,
      selfVel,
      selfFacing: { x: 0, y: 0, z: 1 },
      playerPos,
      playerAlive: false,
      distanceToPlayer: 0,
      selfHealthFraction: 1,
      hasLineOfSight: true,
      attackCooldownRemainingTicks: 0,
      aggroState: "IDLE",
      neighbours: NO_NEIGHBOURS,
      memory: 0,
    },
    selfPos,
    selfVel,
    playerPos,
    steerInput: {
      selfX: 0,
      selfZ: 0,
      moveSpeed: 0,
      desiredX: 0,
      desiredZ: 0,
      neighbours: NO_NEIGHBOURS,
      blocked: false,
      avoidX: 0,
      avoidZ: 0,
      weights: DEFAULT_STEER_WEIGHTS,
    },
    steerResult: { velX: 0, velZ: 0, dirX: 0, dirZ: 0 },
    separation: { x: 0, y: 0, z: 0 },
    nudge: { x: 0, y: 0, z: 0 },
    desired: { x: 0, z: 0 },
    slideOut: { x: 0, z: 0 },
    probeTangent: { x: 0, y: 0, z: 0 },
  };
}

/**
 * Fill `record.neighbours` from `candidates`, excluding the record's own entity,
 * in the candidates' ascending entity-index order (`R-2.11`). The neighbour
 * objects come from `record.neighbourPool` and are rewritten in place; one is
 * created only when this enemy sees more neighbours than on any earlier think.
 */
export function collectNeighbours(record: EnemyAiRecord, candidates: CandidateBuffer): void {
  const pool = record.neighbourPool;
  const out = record.neighbours;
  let used = 0;
  for (let i = 0; i < candidates.length; i += 1) {
    const entry = candidates.entries[i]!;
    // Self is excluded: an entity is never its own neighbour.
    if (entry.handle === record.handle) continue;
    if (used === pool.length) {
      pool.push({ handle: entry.handle, position: { x: 0, y: 0, z: 0 } });
    }
    const neighbour = pool[used]!;
    neighbour.handle = entry.handle;
    neighbour.position.x = entry.x;
    neighbour.position.y = 0;
    neighbour.position.z = entry.z;
    out[used] = neighbour;
    used += 1;
  }
  // The view's length is this think's count; the pooled objects stay in the pool.
  out.length = used;
}
