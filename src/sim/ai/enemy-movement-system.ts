/**
 * `sim/ai/enemy-movement-system` — the registered `EnemyAISystem` (`02` §5.3
 * row 4; `10` §3.1, L2; `15` §5).
 *
 * One `SystemDef` that owns the enemy think cadence (`R-11.7`), the aggro FSM,
 * and the **application** half of the `06` §3.4 split: it reads each enemy's
 * stored behaviour intent, runs it through `steering.ts`'s `R-11.8` pipeline, and
 * writes the resulting transform. Behaviour modules never touch a transform;
 * this system is what does (`06.3.1`, binding).
 *
 * **Order.** `02` §5.3 numbers it 4 — after `PlayerMovementSystem` (3) and before
 * `SpawnSystem` (5), `TargetingSystem` (6) and `AbilitySystem` (7). With
 * `ORDER_GAP = 100` the key is `200`: **above** `PlayerMovementSystem`'s `100`, so
 * the player position it writes into `world.progression` (`R-3.1`) is already this
 * tick's when the AI reads it, and strictly below `TargetingSystem`'s `600`, as the
 * milestone requires, so the tick's targets are resolved from positions this system
 * has already written.
 *
 * **Phase.** `02` §5.4's R-14.3 matrix gives the enemy AI `RUN_ACTIVE` only,
 * matching every other gameplay system.
 *
 * **No per-enemy physics (`AGENTS.md` §4, `06` §4.4).** Enemy collision goes
 * through the **spatial hash** and the shared XZ narrow-phase tests in
 * `sim/combat/collision` — never a Rapier body per enemy. `06` §4.4 additionally
 * records that enemies are **not** blocked by the player capsule: they may
 * overlap the player so a swarm cannot body-block the survivor loop. Enemy-vs-
 * enemy contact resolves through separation (`06` §4.1), not hard blocking, so
 * crowds flow instead of jamming.
 *
 * **No pathfinding (`06` §4.6`, `R-11.4`, BINDING).** This system steers,
 * pursues directly and avoids locally. There is no navmesh, no A* and no graph —
 * `15` §5 M4 lists pathfinding as a non-goal, so adding one implements something
 * the milestone forbids.
 *
 * **Hot-path discipline (`AGENTS.md` §4).** The per-tick body walks one array
 * ascending and allocates no object of its own: every buffer it writes — the
 * candidate and neighbour buffers, the behaviour input, the steering input and
 * result, the slide landing point — are the sim's `enemyAiScratch` (`sim/ai/enemy-ai-scratch`), built once
 * per run, and the steering primitives write into it rather than returning
 * literals. The expensive half — the neighbour query and the behaviour `think` —
 * runs only on the staggered think tick (`R-11.7`, `06` §4.3), so per-tick cost
 * is ≈`aliveEnemies / AI_THINK_INTERVAL_TICKS`, not `aliveEnemies`.
 *
 * **No run state at module scope.** The scratch is per sim, and the only per-enemy
 * result that outlives a think — the neighbours it found — is stored on that
 * enemy's own AI record, which `R-16.5` hashes. The one module-scope value is the
 * move env cache, derived from immutable region records (`enemySolidsFor`'s own cache
 * discipline); two sims stepped in one process therefore share nothing that a run
 * can write (`02` §2.3).
 */

import { nearestPlayer } from "../player";
import type { EntityHandle } from "@/core/ecs";
import { idx, NULL_HANDLE } from "@/core/ecs";
import type { Vec3 } from "@/core/math";
import { EPS_NORM } from "@/core/math";
import { TICKS_PER_SECOND } from "@/core/time";
import { loadRegion } from "@/content/maps";
import type { Sim } from "../bootstrap";
import {
  SHOCK_PARALYSIS_ACTION_RATE,
  SHOCK_PARALYSIS_TICKS_ON,
  SHOCK_PARALYSIS_TICKS_PERIOD,
  isActive,
  slowMagnitude,
  type HealthRecord,
  type StatusStore,
} from "../combat";
import {
  enemyMoveBackend,
  enemySolidsFor,
  probeBlocked,
  slideXZ,
  type Bounds,
  type RegionGeometry,
  type SolidSet,
} from "@/sim/world";
import type { BehaviourInstance } from "./behaviours/behaviour";
// The AI record table and its attach/detach lifecycle live in a leaf module so
// `sim/spawn`'s drain can reach `attachEnemy` without closing an `IR-8` cycle
// through `bootstrap` (`AGENTS.md` §3). Only what this module's own body *calls*
// is imported here; the full surface is re-exported below.
import { aiRecordsFor, behaviourInstancesFor } from "./enemy-ai-registry";
import {
  advanceAggro,
  motionIntentXZInto,
  shouldThinkThisTick,
  tickAttackTimers,
  type EnemyAiRecord,
} from "./enemy-ai-core";
import { collectNeighbours, type EnemyAiScratch } from "./enemy-ai-scratch";
import { goddessPullOf } from "../defense/pull";

/** Inside this distance of the hero a monster of a defense run turns on him, metres. */
const HERO_AGGRO_M = 7;

/** Inside this distance of her a monster keeps to the goddess, metres. */
const GODDESS_ENGAGE_M = 4.5;
import { collectTaunters, tauntTargetInto } from "./taunt";
import { applyStatusInterrupt } from "./enemy-damage-reaction";
import {
  AVOID_PROBE_M,
  avoidance,
  integrateAxis,
  separation,
  steerWithSeparation,
  stepUnstick,
  unstickVelocity,
} from "./steering";
import { phaseMask, type SystemDef } from "../systems/system-def";

/** One fixed timestep in seconds (`R-1.1`). */
const DT_S = 1 / TICKS_PER_SECOND;

/**
 * The `EnemyAISystem` descriptor (`02` §5.1/§5.3 row 4).
 *
 * Its `run` advances every enemy's timers, performs the staggered think on the
 * tick each enemy's index selects, and applies the resulting intent through
 * `R-11.8`'s steering pipeline.
 */
export const EnemyAISystem: SystemDef = {
  id: "EnemyAISystem",
  order: 200,
  phaseMask: phaseMask("RUN_ACTIVE"), // 02 §5.4: RUN_ACTIVE only
  needsRender: false,
  run(sim: Sim): void {
    runEnemyAi(sim);
  },
};

/**
 * **Re-exported unchanged**, so every existing consumer of this module's public
 * surface keeps working: the registry functions moved to `./enemy-ai-registry`
 * for the boundary reason given at their import above, and this module remains
 * the name the AI system is reached by (`sim/ai`'s public entrypoint).
 *
 * `sim/spawn/spawn-drain` deliberately imports the **leaf** rather than this
 * module — importing here would re-close the `IR-8` cycle the split exists to
 * break.
 */
export {
  aiRecordFor,
  aiRecordsFor,
  attachEnemy,
  behaviourInstancesFor,
  detachEnemy,
} from "./enemy-ai-registry";

// ---------------------------------------------------------------------------
// The arena an enemy collides with.
// ---------------------------------------------------------------------------

/** The authored geometry an enemy move resolves against. */
interface EnemyMoveEnv {
  readonly solids: SolidSet;
  readonly bounds: Bounds;
  /** The region record the solids derive from, handed to an installed move backend. */
  readonly region: RegionGeometry;
}

/** The env derived from each immutable region record; it holds no run state. */
const moveEnvByRegion = new WeakMap<object, EnemyMoveEnv>();

/**
 * The arena a walking enemy collides with: the loaded region's solids and bounds
 * (`R-2.4`, `R-2.9`), or `undefined` when the world's region is not an authored
 * one (a bare test world), in which case the enemy walks unobstructed. The solid
 * set is cached per region record.
 */
function moveEnvFor(world: Sim["world"]): EnemyMoveEnv | undefined {
  // A bare test world has no stage machine; its enemies walk unobstructed.
  const stage = world.stage as { readonly regionId?: string } | undefined;
  if (stage?.regionId === undefined) return undefined;
  const region = loadRegion(stage.regionId as Parameters<typeof loadRegion>[0]);
  if (region === undefined) return undefined;
  let env = moveEnvByRegion.get(region);
  if (env === undefined) {
    env = { solids: enemySolidsFor(region), bounds: region.bounds, region };
    moveEnvByRegion.set(region, env);
  }
  return env;
}

// ---------------------------------------------------------------------------
// The per-tick body.
// ---------------------------------------------------------------------------

/**
 * Advance the enemy AI one tick: timers, the staggered think, and the movement
 * application.
 *
 * The three halves are ordered deliberately. Timers tick **every** tick, because
 * `R-11.10`'s wind-up and `R-11.9`'s cooldown are real durations — decrementing
 * them on the think cadence would make a 0.35 s telegraph six times too long.
 * The think runs only on the staggered tick (`R-11.7`). Movement application
 * also runs every tick (`06` §4.3: *"Integration (`moveTowards`, `R-11.8`) runs
 * every tick but is branch-free arithmetic with no neighbour queries"*), so an
 * enemy keeps accelerating toward the intent its last think produced.
 *
 * **Each enemy steers by its own neighbours.** The think writes this enemy's
 * neighbour query into this enemy's record (`EnemyAiRecord.neighbours`), and
 * application folds separation over that set on every tick until the enemy
 * thinks again. No neighbour set is shared between enemies or sims, so a
 * non-thinking enemy cannot steer by another enemy's — or another sim's —
 * neighbours; and because the set is read across ticks, `R-16.5` folds it.
 */
function runEnemyAi(sim: Sim): void {
  const world = sim.world;
  const scratch = sim.enemyAiScratch;
  const records = aiRecordsFor(world);
  const instances = behaviourInstancesFor(world);
  const transform = transformStoreOf(world);
  const velocity = velocityStoreOf(world);
  if (transform === undefined) return;

  const tick = world.tick;
  const health = healthStoreOf(world);
  const statuses = world.stores.byName.get("StatusEffects") as StatusStore | undefined;
  // The authored arena, resolved once per tick; `undefined` keeps the
  // unobstructed walk of a world with no authored region.
  const env = moveEnvFor(world);

  // The `R-2.10` broad phase this system queries must hold **this tick's**
  // positions. `CollisionSystem` rebuilds it at order 900 — *after* this system
  // at 200 — so without a rebuild here the AI would steer against last tick's
  // neighbour set, which is a stale-state defect rather than a slowdown.
  // `projectile-system` (order 800) rebuilds it for the same reason before its
  // own query; this is the same pattern at the tick's first consumer.
  rebuildSpatialHash(world);

  // The player is read once per tick: this system writes enemy rows only, so the
  // player's position and liveness are the same for every enemy's think.
  const playerHandle = playerHandleOf(world);
  const playerAlive = playerHandle !== undefined;
  readPlayerPosition(world, transform, playerHandle, scratch.playerPos);
  // D-453: an enemy in a guardian's reach thinks toward the guardian instead of the player.
  // `scratch.playerPos` is the think target, reset to the player before each enemy's think.
  const taunters = collectTaunters(world);
  // D-682: in a defense run every monster closes on the goddess, so the flow field's goal is her.
  const pull = goddessPullOf(world);
  const playerX = scratch.playerPos.x;
  const playerZ = scratch.playerPos.z;
  if (env !== undefined) {
    const goalX = pull === undefined ? playerX : pull.x;
    const goalZ = pull === undefined ? playerZ : pull.z;
    scratch.flow.refresh(env.solids, env.bounds, tick, goalX, goalZ);
    scratch.bossFlow.refresh(env.solids, env.bounds, tick, goalX, goalZ);
  }
  const coPlayers = world.progression.coPlayers;

  // Ascending entity index (`R-2.11`). `records` is a sparse array; the walk is
  // by index so a hole is skipped without changing the order of the rest.
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];
    if (record === undefined) continue;
    // A stale record whose slot was recycled is dropped rather than moved on
    // behalf of a different entity (R-16.7).
    if (idx(record.handle) !== index) continue;

    // R-7.6: a dying or invulnerable entity does not move or act.
    if (health !== undefined && !isEntityActive(health, record.handle, tick)) continue;

    // R-8.3: a paralysed (Shock) enemy's attack timers advance on 3 of every 5 ticks.
    const container0 = statuses?.peek(record.handle);
    const paralysed = container0 !== undefined && container0.isParalysed();
    if (!paralysed || tick % SHOCK_PARALYSIS_TICKS_PERIOD < SHOCK_PARALYSIS_TICKS_ON) {
      tickAttackTimers(record);
    }

    // R-8.9/R-8.3: a stunned or frozen enemy loses its wind-up and neither
    // thinks nor moves; its cooldown keeps ticking (above).
    const locked = statuses !== undefined && statuses.isActionLocked(record.handle, tick);
    applyStatusInterrupt(record, locked);
    if (locked) {
      record.lastTick = tick;
      continue;
    }

    const row = transform.get(index);
    if (row === undefined) continue;
    const selfX = row["x"] ?? 0;
    const selfZ = row["z"] ?? 0;

    // --- the staggered think (`R-11.7`) ---
    if (shouldThinkThisTick(index, tick)) {
      scratch.playerPos.x = playerX;
      scratch.playerPos.z = playerZ;
      // D-680: with co-op players, think toward the nearest one (ties to the lowest index).
      if (coPlayers.length > 0) {
        const nearest = nearestPlayer(world.progression, selfX, selfZ);
        if (nearest > 0) {
          const co = coPlayers[nearest - 1]!;
          scratch.playerPos.x = co.playerX;
          scratch.playerPos.z = co.playerZ;
        }
      }
      // D-685: in a defense run a monster that has the hero within reach turns on him, so he is
      // hit like anywhere else; only the ones farther off keep marching on the goddess.
      const heroDx = scratch.playerPos.x - selfX;
      const heroDz = scratch.playerPos.z - selfZ;
      // A monster already at her side keeps to her: she comes before the hero when both are in reach.
      const goddessDx = pull === undefined ? 1e9 : pull.x - selfX;
      const goddessDz = pull === undefined ? 1e9 : pull.z - selfZ;
      const onHero =
        pull !== undefined &&
        heroDx * heroDx + heroDz * heroDz <= HERO_AGGRO_M * HERO_AGGRO_M &&
        goddessDx * goddessDx + goddessDz * goddessDz > GODDESS_ENGAGE_M * GODDESS_ENGAGE_M;
      if (!onHero) tauntTargetInto(taunters, selfX, selfZ, scratch.playerPos);
      thinkEnemy(
        world,
        scratch,
        record,
        instances[index],
        selfX,
        selfZ,
        playerAlive,
        velocity,
        env,
      );
    }

    // --- application: `R-11.8`'s pipeline, every tick ---
    // R-8.3: the strongest live Slow scales the enemy's movement speed.
    const container = statuses?.peek(record.handle);
    let speedMult = container === undefined ? 1 : 1 - slowMagnitude(container);
    // R-8.3: paralysis (Shock) cuts movement to its action rate; the stronger of it and Slow wins.
    if (paralysed && speedMult > SHOCK_PARALYSIS_ACTION_RATE)
      speedMult = SHOCK_PARALYSIS_ACTION_RATE;
    applyMovement(scratch, record, env, selfX, selfZ, transform, velocity, index, speedMult);
    record.lastTick = tick;
  }
}

/**
 * One enemy's think tick (`R-11.7`): gather neighbours from the spatial hash
 * into this enemy's record, build the `06` §3.1 `BehaviourInput`, call
 * the module, and **store the intent** (`06` §3.4 — the module returns intent;
 * nothing here writes a transform).
 *
 * `06` §4.3's budget is what shapes this function: the neighbour query is one
 * `queryRadius` against the shared grid, and it happens here — once per enemy per
 * think tick — rather than per frame.
 */
/** Inside this distance to its target an enemy never follows the flow field, metres. */
const FLOW_MIN_DISTANCE_M = 6;

function thinkEnemy(
  world: Sim["world"],
  scratch: EnemyAiScratch,
  record: EnemyAiRecord,
  instance: BehaviourInstance | undefined,
  selfX: number,
  selfZ: number,
  playerAlive: boolean,
  velocity: VelocityView | undefined,
  env: EnemyMoveEnv | undefined,
): void {
  const playerPos = scratch.playerPos;
  const dx = playerPos.x - selfX;
  const dz = playerPos.z - selfZ;
  const distance = Math.sqrt(dx * dx + dz * dz);

  // The aggro FSM (`R-11.7`). The module's `stateChange` is applied on top by
  // `advanceAggro`, which also owns the leash return to IDLE.
  const moduleState = instance === undefined ? undefined : record.intent.stateChange;
  const wasEngaged = record.aggro !== "IDLE";
  record.aggro = advanceAggro(record.aggro, distance, playerAlive, moduleState);
  // `R-11.7`'s leash return: only a transition OUT of engagement sends the enemy
  // home. An enemy that was already IDLE stays under its module's control.
  if (wasEngaged && record.aggro === "IDLE") record.returningHome = true;

  // An enemy with no module runs no neighbour query and so steers by no
  // neighbours: the query feeds the module's input and the steering its intent drives.
  record.neighbours.length = 0;
  if (instance !== undefined) {
    // `R-2.11`: candidates come back ascending by entity index, and the
    // separation fold preserves that order, so float accumulation is
    // reproducible.
    world.spatialHash.queryRadius(selfX, selfZ, NEIGHBOUR_QUERY_RADIUS_M, scratch.candidates);
    collectNeighbours(record, scratch.candidates);

    const slot = idx(record.handle);
    const input = scratch.input;
    input.tick = world.tick;
    scratch.selfPos.x = selfX;
    scratch.selfPos.y = 0;
    scratch.selfPos.z = selfZ;
    scratch.selfVel.x = velocity?.vxOf(slot) ?? 0;
    scratch.selfVel.y = 0;
    scratch.selfVel.z = velocity?.vzOf(slot) ?? 0;
    input.selfFacing = record.intent.facing;
    input.playerAlive = playerAlive;
    input.distanceToPlayer = distance;
    input.selfHealthFraction = healthFractionOf(world, record.handle);
    // `R-11.7`: "Detection ignores line of sight in the MVP (open arenas)."
    // The input stays `true` because the rule says detection ignores line of
    // sight — not because the world lacks geometry: this tick's move env
    // carries the region solids, and `segmentBlocked` in `sim/world` is the
    // segment query should a later rule extend detection.
    input.hasLineOfSight = true;
    input.attackCooldownRemainingTicks = record.cooldownTicksLeft;
    input.aggroState = record.aggro;
    input.memory = record.behaviourMemory;
    input.neighbours = record.neighbours;

    const intent = instance.think(record.handle, input);
    record.intent = intent;
    // `06` §3.4: the module returned its new memory as intent; the system stores it.
    if (intent.memory !== undefined) record.behaviourMemory = intent.memory;
  }

  // The leash return (`R-11.7`): back to IDLE **and the spawn anchor**.
  //
  // This applies only on a *leash break* — a transition out of an engaged state
  // — which `returningHome` records. It must NOT apply to a merely-IDLE enemy:
  // `IDLE` is every enemy's initial state, and overriding the module's intent
  // there would silently discard what the module returned, so an unalerted enemy
  // would never do anything at all.
  //
  // Returning on foot rather than by teleport is deliberate: `06` §4.6 prefers
  // "ring/anchor spawn placement so enemies never start behind walls" over any
  // relocation, and a teleport here would be the despawn/re-spawn path §4.5
  // reserves for a genuinely stuck enemy.
  if (record.returningHome) {
    const homeDx = record.spawnAnchorX - selfX;
    const homeDz = record.spawnAnchorZ - selfZ;
    const homeDist = Math.sqrt(homeDx * homeDx + homeDz * homeDz);
    if (homeDist > ANCHOR_ARRIVE_RADIUS_M) {
      record.intent = {
        desiredVelocity: { x: homeDx / homeDist, y: 0, z: homeDz / homeDist },
        facing: record.intent.facing,
        attack: null,
      };
    } else {
      // Home again: stop returning and stand at the anchor.
      record.returningHome = false;
      record.intent = {
        desiredVelocity: { x: 0, y: 0, z: 0 },
        facing: record.intent.facing,
        attack: null,
      };
    }
  }

  // D-672: an enemy that wants to close on a target a big solid hides takes the flow field's way
  // round it. `lineBlocked` is a grid walk over the static nav cells, so the choice is made once
  // per think and the intent stays consistent until the next one.
  if (env !== undefined && !record.returningHome && distance > FLOW_MIN_DISTANCE_M) {
    const dv = record.intent.desiredVelocity;
    const mag = Math.sqrt(dv.x * dv.x + dv.z * dv.z);
    if (
      mag > EPS_NORM &&
      dv.x * dx + dv.z * dz > 0 &&
      scratch.flow.leadsTo(playerPos.x, playerPos.z) &&
      scratch.flow.lineBlocked(selfX, selfZ, playerPos.x, playerPos.z) &&
      scratch.flow.direction(selfX, selfZ, scratch.flowDir)
    ) {
      record.intent = {
        ...record.intent,
        desiredVelocity: { x: scratch.flowDir.x * mag, y: 0, z: scratch.flowDir.z * mag },
      };
    }
  }

  // Local avoidance probe (`06` §4.3, `R-11.8`): one O(1) forward probe of
  // `AVOID_PROBE_M` along the final intent direction, run only here on the
  // think tick (`R-11.7` cadence). When it hits an authored solid, both
  // perpendicular candidates get the same probe and `avoidance` picks the
  // tangent toward the freer side — a boolean choice, never a float low-bit
  // (`R-16.6`). The verdict is held on the record so the every-tick application
  // feeds steering its third term without paying for a per-tick query; with no
  // authored arena, or no intent to probe, the trio stays neutral.
  const want = record.intent.desiredVelocity;
  const wantLen = Math.sqrt(want.x * want.x + want.z * want.z);
  if (env === undefined || wantLen < EPS_NORM) {
    record.avoidBlocked = false;
    record.avoidX = 0;
    record.avoidZ = 0;
  } else {
    const dirX = want.x / wantLen;
    const dirZ = want.z / wantLen;
    const radius = record.capsuleRadiusM;
    const height = record.capsuleHeightM;
    if (probeBlocked(env.solids, selfX, selfZ, dirX, dirZ, AVOID_PROBE_M, radius, height)) {
      // A *fresh* block probes the two perpendicular candidates once; the slide
      // then commits to that side until the forward probe clears (`06` §4.3:
      // "move around it"). Re-probing the sides on every think tick while the
      // capsule is pressed to the face makes the contact tilt alternate the
      // verdict and pins the enemy at the block centre, so the commitment is
      // what turns the tangent into travel. Only booleans decide the side
      // (`R-16.6`); with neither candidate free the tangent is the minimal
      // perpendicular and `06` §4.5's ladder recovers from there.
      if (!record.avoidBlocked) {
        const leftFree = !probeBlocked(
          env.solids,
          selfX,
          selfZ,
          -dirZ,
          dirX,
          AVOID_PROBE_M,
          radius,
          height,
        );
        const rightFree = !probeBlocked(
          env.solids,
          selfX,
          selfZ,
          dirZ,
          -dirX,
          AVOID_PROBE_M,
          radius,
          height,
        );
        record.avoidLeftSide = !(rightFree && !leftFree);
      }
      avoidance(dirX, dirZ, record.avoidLeftSide, !record.avoidLeftSide, scratch.probeTangent);
      record.avoidBlocked = true;
      record.avoidX = scratch.probeTangent.x;
      record.avoidZ = scratch.probeTangent.z;
    } else {
      record.avoidBlocked = false;
      record.avoidX = 0;
      record.avoidZ = 0;
    }
  }
}

/**
 * Apply one enemy's stored intent through `R-11.8`'s pipeline and write the
 * resulting transform. This is the **application** half of `06.3.4`.
 *
 * `06` §5.1 step 2 is honoured before steering: a **committed** enemy (wind-up,
 * active frame, recovery, stagger or fuse) contributes no desired direction, so
 * `motionIntentXZInto` writes zero. Separation over the neighbours this enemy's
 * last think found still applies, which is what lets a swarm settle around a
 * winding-up enemy instead of stacking on it.
 */
function applyMovement(
  scratch: EnemyAiScratch,
  record: EnemyAiRecord,
  env: EnemyMoveEnv | undefined,
  selfX: number,
  selfZ: number,
  transform: StoreView,
  velocity: VelocityView | undefined,
  index: number,
  speedMult: number,
): void {
  const desired = motionIntentXZInto(record, scratch.desired);

  const steerInput = scratch.steerInput;
  steerInput.selfX = selfX;
  steerInput.selfZ = selfZ;
  steerInput.moveSpeed = record.moveSpeed * speedMult;
  steerInput.desiredX = desired.x;
  steerInput.desiredZ = desired.z;
  // The avoidance trio (`06` §4.3 term 3) is the think tick's probe verdict,
  // held on the record so the newest probe steers every tick while the O(1)
  // query stays budgeted to the think cadence (`R-11.7`, `R-11.8`). It is
  // neutral while no forward probe has hit anything — the slide on the write
  // path keeps a free axis alive (`R-3.10`), and the unstick rules below
  // recover a genuine stuck state.
  steerInput.blocked = record.avoidBlocked;
  steerInput.avoidX = record.avoidX;
  steerInput.avoidZ = record.avoidZ;

  // `06` §4.1 separation over this enemy's own last-think neighbours, from its
  // current position, in their ascending-index order (`R-2.11`).
  separation(selfX, selfZ, record.neighbours, scratch.separation);
  const result = steerWithSeparation(
    steerInput,
    scratch.separation.x,
    scratch.separation.z,
    scratch.steerResult,
  );

  // The velocity carried from the previous tick (`Velocity` store, `02` §7.4.1:
  // "integrated into `Transform` on the next tick"). A slot with no row reads 0.
  const currentVX = velocity?.vxOf(index) ?? 0;
  const currentVZ = velocity?.vzOf(index) ?? 0;

  // `R-11.8`'s integrator: accelerate toward the target by at most
  // `ENEMY_ACCEL_MPSS × dt`, every tick, branch-free. The target is capped at
  // `moveSpeed` by the combination, so the carried velocity converges on the
  // archetype's speed and never exceeds it.
  const nextVX = integrateAxis(currentVX, result.velX, DT_S);
  const nextVZ = integrateAxis(currentVZ, result.velZ, DT_S);

  // `06` §4.5's unstick is measured against the **desired** magnitude: an enemy
  // that was told to move and did not is stuck, while one standing still on
  // purpose is not.
  const desiredMagnitude = Math.sqrt(desired.x * desired.x + desired.z * desired.z);
  // `06` §4.5 step 1 runs the recovery push "in the direction of the freer
  // avoidance side": while a probe verdict is live that direction is the
  // committed avoidance tangent — never the pursuit vector, which points into
  // the blocker the enemy is stuck against. Where no probe has fired the
  // pursuit direction stands in, normalised to the unit vector `stepUnstick`
  // stores and `unstickVelocity` scales by `UNSTICK_NUDGE_MPS`.
  let nudgeX = record.avoidX;
  let nudgeZ = record.avoidZ;
  if (!record.avoidBlocked && desiredMagnitude > EPS_NORM) {
    nudgeX = desired.x / desiredMagnitude;
    nudgeZ = desired.z / desiredMagnitude;
  }
  const outcome = stepUnstick(
    record.unstick,
    record.lastTick,
    selfX,
    selfZ,
    desiredMagnitude,
    nudgeX,
    nudgeZ,
  );
  if (outcome === "release") {
    // `06` §4.5 step 2: the stuck enemy is repositioned in place to a valid ring
    // position (R-11.15) — the same entity is moved, so its rows, target state
    // and the R-11.14 concurrency count carry over. Placement belongs to the
    // spawn director, so this records the request rather than placing anything
    // itself; the director's drain fills it, and with no legal placement the
    // flag stays pending for the next pass (R-18.3 skip-and-keep).
    record.stuckReleasePending = true;
  }

  // `06` §4.5's nudge is a velocity contribution, added after integration so it
  // is not smoothed away by the accelerator. It moves the position this tick but is
  // not carried: the stored velocity is the integrated one, so a nudge cannot
  // accumulate across ticks.
  unstickVelocity(record.unstick, scratch.nudge);
  const stepVX = nextVX + scratch.nudge.x;
  const stepVZ = nextVZ + scratch.nudge.z;

  // The candidate point goes through the shared slide mover: sweep X then Z
  // against the authored solids with this record's `R-11.2` capsule, then land
  // inside the bounds inset by the radius (`06` §4.4, `R-3.10`, `R-2.5`,
  // `R-2.4`). With no authored arena the candidate is written raw — the
  // unobstructed walk. The landing point lands in `scratch.slideOut`, so the
  // step allocates nothing (`AGENTS.md` §4).
  const rawX = selfX + stepVX * DT_S;
  const rawZ = selfZ + stepVZ * DT_S;
  if (env === undefined) {
    scratch.slideOut.x = rawX;
    scratch.slideOut.z = rawZ;
  } else {
    const backend = enemyMoveBackend();
    if (backend !== null) {
      backend.move(
        index,
        env.region,
        env.bounds,
        selfX,
        selfZ,
        rawX,
        rawZ,
        record.capsuleRadiusM,
        record.capsuleHeightM,
        scratch.slideOut,
      );
    } else {
      slideXZ(
        env.solids,
        env.bounds,
        selfX,
        selfZ,
        rawX,
        rawZ,
        record.capsuleRadiusM,
        record.capsuleHeightM,
        scratch.slideOut,
      );
    }
  }

  // **The write must go through the store, not through the row `get()` returned.**
  // `SoAStore.get()` builds a fresh copy on every call (`ecs/stores.ts`), so a
  // write into that copy would be discarded and no enemy would move.
  // `moveTo`/`setFacing` are the store's own `set`-back write path, which is the
  // only way a write reaches a column.
  transform.moveTo?.(index, scratch.slideOut.x, scratch.slideOut.z);
  // `R-11.7`'s aggro state is mirrored onto the transform row for the renderer's
  // read-only snapshot. This is a *write of state the sim owns*, never a behaviour
  // module writing a transform (06.3.1): the module's output was the intent
  // consumed above.
  transform.setFacing?.(index, record.intent.facing.x, record.intent.facing.z);

  // Carry the integrated velocity to the next tick. `setXZ` writes the two
  // columns through the store (same copy-vs-live hazard as the transform write).
  velocity?.setXZ(index, nextVX, nextVZ);
}

// ---------------------------------------------------------------------------
// Store access. Every lookup is defensive because the M4 stores land with their
// own tasks; a world without one is the honest "no such state yet" case rather
// than a crash (`02` §5.3's systems land incrementally).
// ---------------------------------------------------------------------------

/**
 * The minimal store view this system needs.
 *
 * **`moveTo`/`setFacing`/`set` are not decoration — they are the write path.**
 * A store row read through `get()` is a **copy** (`sim/ecs`'s `SoAStore.get`
 * builds a fresh object per call), so mutating it is a silent no-op. This
 * interface declares the store's own mutation surface so the integration below
 * cannot fall back into that trap, and the methods are optional only because a
 * world without the store is the honest "not built yet" case.
 */
interface StoreView {
  get(index: number): Record<string, number> | undefined;
  forEachRow(fn: (index: number, row: Record<string, number>) => void): void;
  /** Write an integrated position back through the store (`R-11.8`). */
  moveTo?(index: number, x: number, z: number): void;
  /** Write the `R-11.7` intent facing mirror back through the store. */
  setFacing?(index: number, facingX: number, facingZ: number): void;
}

/**
 * The `Velocity` store view (`02` §4.4). Reads and writes go through the store's
 * own allocation-free accessors; a slot with no row reads `0` and ignores a write.
 */
interface VelocityView {
  vxOf(index: number): number;
  vzOf(index: number): number;
  setXZ(index: number, vx: number, vz: number): void;
}

function transformStoreOf(world: object): StoreView | undefined {
  return (world as { stores: { byName: ReadonlyMap<string, unknown> } }).stores.byName.get(
    "Transform",
  ) as StoreView | undefined;
}

/**
 * Clear and refill the world's `R-2.10` grid from the `Transform` store,
 * ascending slot index (`R-2.11`).
 *
 * This mirrors `sim/systems/collision-system`'s rebuild. It is reproduced here
 * rather than imported because `sim/ai` sits beside `sim/systems` rather than
 * above it, and `sim/ai/steering` takes exactly
 * `core/math` + `sim/spatial` — so the AI reaches the grid through
 * `sim/spatial`, never through another system's file (`AGENTS.md` §3's
 * downward-only rule). The **logic** is the same three lines; the alternative,
 * an `sim/ai → sim/systems` import, would be an upward edge between peers.
 *
 * `R-7.6`: a dying or invulnerable entity is not inserted, so no neighbour query
 * can find it — the same exclusion `collision-system` applies.
 */
function rebuildSpatialHash(world: object): void {
  const grid = (
    world as { spatialHash: { clear(): void; insert(h: EntityHandle, x: number, z: number): void } }
  ).spatialHash;
  grid.clear();
  const transform = transformStoreOf(world);
  if (transform === undefined) return;
  const health = healthStoreOf(world);
  const nowTick = (world as { tick: number }).tick;
  const handles = (world as { handles: { handleAt(index: number): EntityHandle } }).handles;
  transform.forEachRow((index, row) => {
    // The grid holds each slot's live packed handle (`R-16.7`), as
    // `collision-system`'s rebuild does.
    const handle = handles.handleAt(index);
    if (handle === NULL_HANDLE) return;
    if (health !== undefined && !isEntityActive(health, handle, nowTick)) return;
    grid.insert(handle, row["x"] ?? 0, row["z"] ?? 0);
  });
}

function velocityStoreOf(world: object): VelocityView | undefined {
  return (world as { stores: { byName: ReadonlyMap<string, unknown> } }).stores.byName.get(
    "Velocity",
  ) as VelocityView | undefined;
}

/** The `Health` store view the activity gate needs (`R-7.6`). */
interface HealthView {
  peek(index: EntityHandle): HealthRecord | undefined;
}

function healthStoreOf(world: object): HealthView | undefined {
  return (world as { stores: { byName: ReadonlyMap<string, unknown> } }).stores.byName.get(
    "Health",
  ) as HealthView | undefined;
}

/**
 * `R-7.6`: an entity is active when it is not in its dying window or
 * invulnerable.
 *
 * This reuses `sim/combat`'s `isActive` rather than re-deriving the predicate. A
 * hand-rolled version here read `dyingUntilTick`'s `NO_TICK = -1` sentinel as
 * "already dying" and filtered out **every live entity** — the system ran, found
 * nothing to move, and silently did nothing. That is the class of off-by-sentinel
 * bug `R-7.6`'s single owner exists to prevent, and it was invisible until a test
 * drove the real system and asserted a transform actually moved.
 */
function isEntityActive(health: HealthView, handle: EntityHandle, tick: number): boolean {
  const record = health.peek(handle);
  // No health record: nothing declares it inactive, so it is active.
  if (record === undefined) return true;
  return isActive(record as never, tick);
}

/** `health / maxHealth` of an entity, or `1` when it has no `Health` row. */
function healthFractionOf(world: object, handle: EntityHandle): number {
  const record = healthStoreOf(world)?.peek(handle) as
    { health: number; maxHealth: number } | undefined;
  if (record === undefined || record.maxHealth <= 0) return 1;
  return record.health / record.maxHealth;
}

/**
 * Write the player's XZ position into `out`, or the origin when the world has
 * neither a row nor a run to read.
 *
 * **The `progression` fallback is what makes the AI track the player.**
 * `world.progression.playerX/Z` is the one authoritative player position and
 * `PlayerMovementSystem` (`R-3.1`) is its only writer, while the player entity
 * carries **no** `Transform` row (`sim/player` creates none). A reader that
 * consults only the transform therefore resolves the player to `(0, 0, 0)` for
 * the whole run — the spawn snapshot — and every think-cadence consumer steers
 * at where the player started rather than where they are. The transform is still
 * tried first so a world that does place the player as an ordinary positioned
 * entity (the lab fixtures) keeps reading its own row, which is the same
 * row-then-progression order `sim/snapshot` and `sim/abilities` use.
 *
 * `out.y` stays `0`: enemy steering is XZ only (`R-11.8`), and every consumer
 * normalizes through `normalizeXZInto`, which writes `y` back to `0`.
 */
function readPlayerPosition(
  world: Sim["world"],
  transform: StoreView,
  handle: EntityHandle | undefined,
  out: Vec3,
): void {
  out.x = 0;
  out.y = 0;
  out.z = 0;
  if (handle === undefined) return;
  const row = transform.get(idx(handle));
  const run = world.progression as { playerX: number; playerZ: number } | undefined;
  out.x = row?.["x"] ?? run?.playerX ?? 0;
  out.z = row?.["z"] ?? run?.playerZ ?? 0;
}

/**
 * The player's handle, from the `Player` store's first row. One player in the
 * MVP (`02` §4.4: exactly one live `Player` instance, no player lane is
 * added), so "the first row" is the whole answer and no iteration order decides
 * anything.
 */
function playerHandleOf(world: object): EntityHandle | undefined {
  const store = (world as { stores: { byName: ReadonlyMap<string, unknown> } }).stores.byName.get(
    "Player",
  ) as { forEachRow(fn: (index: number, row: Record<string, number>) => void): void } | undefined;
  if (store === undefined) return undefined;
  let found: EntityHandle | undefined;
  store.forEachRow((index) => {
    if (found === undefined) found = index as EntityHandle;
  });
  return found;
}

/**
 * The neighbour query radius. `06` §4.3 bounds separation to
 * `SEPARATION_RADIUS_M` and notes the radius is under the grid cell so the
 * candidate count stays small; the query uses exactly that radius.
 */
const NEIGHBOUR_QUERY_RADIUS_M = 0.9;

/** The distance at which an idle enemy is considered to be home (`R-11.7`). */
const ANCHOR_ARRIVE_RADIUS_M = 0.5;
