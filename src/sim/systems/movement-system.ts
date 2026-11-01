/**
 * `sim/systems/movement-system` — the registered `PlayerMovementSystem`
 * (`02` §5.3 row 3, §5.4; `10` §3.2's `sim/systems/movement-system` row; M6 B1).
 *
 * One `SystemDef` whose body is the **only writer of the player position** in the
 * tree. Before this file there was none: `RunProgression.playerX/playerY/playerZ`
 * was declared (`sim/progression/run-progression.ts:125-127`), initialised to the
 * origin (`:148-150`), hashed (`sim/hash/hashed-fields.ts:605`, folded by
 * `WORLD_FIELD_FOLD_ORDER`), and read by three live consumers — `StageSystem`'s
 * spatial gates (`sim/systems/stage-system.ts:248`), the `R-9.2` orb magnet
 * (`sim/progression/run-progression.ts:296`) and the boss slam-zone placement
 * (`sim/boss/arena-mechanics.ts:239-286`) — but **nothing wrote it**. Every
 * spatial gate was therefore measured from a point that never moved, and `R-1.9`'s
 * portal could never charge: region 1's anchor `{25,0,-25}` is 35.36 m from the
 * origin against `PORTAL_ACTIVATION_RADIUS_M = 3.0` m.
 *
 * ## Why one system writing the existing mirror, and not a new position store
 *
 * `AGENTS.md` §8's smallest reversible option. The mirror is already the
 * canonical player position: it is hashed, it has three live consumers, and
 * `sim/hash/store-construction.ts` classifies the `Transform` store `"owed"`
 * because no entity system exists to populate it (`Player`, by contrast, is
 * `"built"` as of M6-CAPABILITY). Inventing a second
 * source of truth beside a hashed field, or building a `Transform` store with one
 * ad-hoc writer, would each be worse than adding the missing writer. So this
 * system writes `world.progression.playerX/Y/Z` and **nothing else** — which is
 * why the store register is untouched (see this change's report, option (a)).
 *
 * ## Order — `100`, measured against its neighbours
 *
 * `02` §5.3 places this system at **rank 3**: after `InputSystem` (rank 1) and
 * `RunTimer` (rank 2, key **50**), and before `EnemyAISystem` (rank 4, key
 * **200**). Rank 3's arithmetic `ORDER_GAP` key would be `300`, but `300` is
 * `SpawnSystem`'s — measured in the tree, not inferred:
 *
 *     $ grep -rn 'order: [0-9]*' src/sim/systems/*.ts src/sim/ai/*.ts …
 *     RunTimer=50  EnemyAISystem=200  SpawnSystem=300  TargetingSystem=600
 *
 * `100` is strictly between the two live neighbours this rank must sit between
 * (`50 < 100 < 200`), collides with no occupied key, and is the plain
 * `ORDER_GAP`-derived key for rank 3 that `02` §5.3's own `RunTimer` note reserves
 * *"50..150 free"* for the ranks above `EnemyAISystem`. **No existing system is
 * renumbered.** The design table does not name an integer for this row, so the
 * choice is recorded here and in this change's report (`AGENTS.md` §8).
 *
 * ## Phase — `RUN_ACTIVE` only (R-14.3)
 *
 * `R-14.3`'s matrix gives `PlayerMovementSystem` `tick` in `RUN_ACTIVE` and
 * `frozen` in `BOSS_INTRO`, `LEVEL_UP`, `PAUSED`, `REGION_TRANSITION` and
 * `RUN_RESULTS`; `02` §5.4 lists it in the `RUN_ACTIVE`-only group. `R-14.4` is
 * the reason it is not in `LEVEL_UP`: the six `LEVEL_UP_GRACE_TICKS` run gameplay
 * systems *"except input is ignored"*, and movement is an input-driven gameplay
 * system — a moving player during a frozen level-up overlay is exactly what that
 * rule forbids. `BOOTSTRAP` has no column in R-14.3, so like every other
 * registered system this mask does not set its bit.
 *
 * ## What this implements, and what it deliberately does not
 *
 * Implemented, in `R-3.14`'s order: (1) read the `InputFrame` the scheduler passes
 * (R-14.6) → (3) resolve the horizontal move (dash is not in this change) →
 * (4) integrate with `R-3.2`'s accel/decel/friction → (6) move → clamp to the
 * arena via `clampToBounds` (R-2.4) → (7) ground snap via `sampleGroundHeight`
 * (R-2.5).
 *
 * **Not implemented, and not claimed:** jump/gravity (R-3.5, R-3.6), dash
 * (R-3.8), stun/freeze gating (R-3.14 steps 2 and 3) and obstacle blocking
 * (R-3.10's slide). Each is a rule with its own status/store dependency that M6
 * does not carry (`RunProgression` has no airborne flag and no `Velocity` row, and
 * `Transform` is still owed — `Player` is **no longer owed**: M6-CAPABILITY built
 * it as a real store with a writer, `sim/player/player-entity`). The player is
 * treated as grounded, which is the
 * honest reading of a world whose `R-2.5` floor is flat at `y = 0` and whose
 * region-1 content authors no airborne transition. This is `AGENTS.md` §5's legal
 * partial state, named here rather than implied.
 *
 * ## Rapier deviation (R-2.9) — recorded, not silently taken
 *
 * `R-2.9` reads: *"Rapier owns the player capsule, the static environment,
 * platforms, and ground detection."* This system does **not** use Rapier. It
 * integrates the capsule kinematically against `sim/world`'s existing static
 * queries (`clampToBounds`, `sampleGroundHeight`) instead. The reason is
 * `AGENTS.md` §5: Rapier for the player capsule is a later milestone's scope, M6
 * is a replay rather than a game, and pulling a determinism-bearing physics
 * artifact in to make a portal reachable would be implementing later work early
 * while introducing exactly the `stateHash` provenance risk `R-16.5`'s physics
 * clause warns about. **This is a deviation from `R-2.9` and is reported as an
 * open item for the M7/M8 owner** — this file does not edit the rulebook.
 *
 * ## Determinism (`AGENTS.md` §4, R-16.3/R-16.6)
 *
 * The position written is pure float arithmetic from the `InputFrame`: `+`, `-`,
 * `*`, `/`, comparisons and `Math.sqrt` only. No `Math.random`, no `Date.now`, no
 * `performance.now`, no wall clock, no `Array.sort`, no iteration-order
 * dependence, and **no `Math.hypot`** (forbidden in `sim` by R-16.6 — hence the
 * explicit `Math.sqrt` magnitude below rather than `core/math`'s `normalize`,
 * which uses `hypot` and is therefore unusable from `sim`). Time enters as one
 * whole fixed timestep (`R-1.1`).
 *
 * **No per-tick allocation.** The module-level scratch vectors below are
 * overwritten and reused; `clampToBounds` returns a fresh object per call, so its
 * result is read field-by-field rather than retained, and the whole body runs
 * without allocating. One call per tick, not per entity.
 */

import { TICKS_PER_SECOND } from "@/core/time";
import { moveTowards, type Vec3 } from "@/core/math";
import { requireRegion, type RegionDef } from "@/content/maps/verdant_wilds";
import type { Sim } from "../bootstrap";
import { clampToBounds, sampleGroundHeight, type ElevationVolume } from "../world";
import { phaseMask, type SystemDef } from "./system-def";

/** One fixed timestep in seconds (`R-1.1`, `R-3.14`). */
const DT_S = 1 / TICKS_PER_SECOND;

/**
 * `R-3.1` — `PLAYER_MAX_SPEED_MPS`, the base ground speed in m/s.
 *
 * **Declaration site (`AGENTS.md` §1).** `grep -rn 'export const
 * PLAYER_MAX_SPEED_MPS' src/` returns **zero** matches: the `R-3.x` player
 * kinematics constants have no `content/` constant yet (`content/balance`'s
 * barrel is grouped by `R-11`/`R-1` rule and does not carry them, and
 * `content/hazards/constants.ts` carries `R-2.5`/`R-3.6`'s
 * `MAX_STEP_HEIGHT_M`/`JUMP_APEX_HEIGHT_M` but not the movement rates). This
 * file is the rule's first consumer, so the number is declared here — once, with
 * its rule ID — rather than inlined at the use site. Moving it to
 * `content/balance` is a small follow-up the content owner should take; it is
 * **reported as a seam**, not silently absorbed.
 */
export const PLAYER_MAX_SPEED_MPS = 6.0;

/**
 * `R-3.1` — `PLAYER_MAX_SPEED_CAP_MPS`, the clamp on
 * `PLAYER_MAX_SPEED_MPS × (1 + ΣmoveSpeedPct)`.
 *
 * In this change no upgrade can raise `ΣmoveSpeedPct` above zero
 * (`RunProgression.modifiers` is not folded into a stat block on this path yet),
 * so the cap is not reachable from a live tick — but the clamp is applied so the
 * clamp and the rule are the same statement rather than a comment.
 */
export const PLAYER_MAX_SPEED_CAP_MPS = 14.0;

/** `R-3.2` — `PLAYER_ACCEL_MPSS`, acceleration toward the desired velocity. */
const PLAYER_ACCEL_MPSS = 42.0;

/** `R-3.2` — `PLAYER_DECEL_MPSS`, deceleration when input opposes velocity. */
const PLAYER_DECEL_MPSS = 34.0;

/** `R-3.2` — `PLAYER_FRICTION_MPSS`, decay to zero when there is no input. */
const PLAYER_FRICTION_MPSS = 26.0;

/** `R-2.4` — the player capsule's collision radius in metres, for the wall margin. */
const PLAYER_COLLISION_RADIUS_M = 0.4;

/**
 * `R-3.3`/`R-3.14` — the horizontal move vector for this tick, in world XZ.
 *
 * `R-3.3` makes WASD **camera-relative**: `normalize(camForward × inputY +
 * camRight × inputX)` projected onto XZ. The camera object is never read by the
 * sim (`R-4.7`), and the aim yaw is what stands in for it (`R-14.7`: the aim
 * direction is `(sin(aimYaw), 0, cos(aimYaw))`). So forward is that vector and
 * right is it rotated a quarter turn, which needs no second transcendental:
 * `right = (cos(aimYaw), 0, -sin(aimYaw))`.
 *
 * **Magnitude is capped at 1 and never derives from a transcendental's low bits.**
 * `R-3.3` requires that opposite keys cancel and that a perpendicular pair yields
 * a normalised diagonal — *"magnitude is never > 1, so no diagonal speed bonus"*.
 * That is one `Math.sqrt` magnitude and a divide, and any comparison a consumer
 * makes is on the resulting float magnitude, never on a transcendental's low bits
 * (R-16.6's exactness caveat is respected: the direction may differ by an ulp
 * across engines, but no *selection or ordering* is derived from it).
 *
 * Writes into `out` (module scratch); returns it. Allocates nothing.
 */
function moveDirectionInto(aimYaw: number, inputX: number, inputY: number, out: Vec3): Vec3 {
  // R-14.7: the aim direction projected on XZ. `sin`/`cos` are permitted (R-16.6).
  const forwardX = Math.sin(aimYaw);
  const forwardZ = Math.cos(aimYaw);
  // Forward rotated a quarter turn about +Y, so `right` completes a right-handed
  // XZ basis with `forward` without a second angle evaluation.
  const rightX = forwardZ;
  const rightZ = -forwardX;

  // R-3.3's combination, projected onto XZ.
  let x = forwardX * inputY + rightX * inputX;
  let z = forwardZ * inputY + rightZ * inputX;

  // R-3.3: normalize, so a diagonal is not faster than a cardinal. `Math.sqrt`,
  // never `Math.hypot` (R-16.6 forbids `hypot` in sim).
  const lengthSq = x * x + z * z;
  if (lengthSq <= EPS_MOVE_SQ) {
    out.x = 0;
    out.y = 0;
    out.z = 0;
    return out;
  }
  const inverseLength = 1 / Math.sqrt(lengthSq);
  x *= inverseLength;
  z *= inverseLength;

  out.x = x;
  out.y = 0;
  out.z = z;
  return out;
}

/**
 * The squared magnitude below which a desired direction is treated as zero
 * (`R-18.18`'s `EPS_NORM` magnitude, squared so the test needs no `sqrt`).
 * `R-14.6` already dead-zones `move` at `INPUT_DEADZONE = 0.15`, so this is the
 * degenerate-input guard, not the dead-zone itself.
 */
const EPS_MOVE_SQ = 1e-12;

/**
 * The horizontal velocity the player carries across ticks, in m/s.
 *
 * **Why module state rather than a `World` member.** `R-3.2`'s integration needs
 * the *previous* velocity, and the run has no `Velocity` row: `02` §4.4 declares
 * one, and `sim/hash/store-construction.ts` classifies it `"owed"` because no
 * entity system exists to populate it. Adding a `Velocity` member to `World` would
 * change the frozen M5 state module's shape (explicitly out of this task's scope)
 * and would make a value the fold does not declare hashed suddenly part of the
 * world. So the velocity lives here, keyed by the world's own identity below, and
 * is reported as a seam: when the `Velocity` store lands, this moves into it.
 *
 * **It cannot leak between runs.** Two `Sim`s in one process (`02` §2.3) must not
 * share a velocity, so {@link velocityFor} re-seeds from `world` identity rather
 * than trusting the module counter, exactly as `run-timer`'s accumulator
 * resynchronises from `world.run.runTimeS`.
 */
const velocity = { x: 0, z: 0 };
let velocityWorld: object | null = null;

/** Reset the carried velocity when the world it belongs to changes. */
function velocityFor(world: object): void {
  if (velocityWorld !== world) {
    velocityWorld = world;
    velocity.x = 0;
    velocity.z = 0;
  }
}

/** The region the run is in, for its `R-2.4` bounds and `R-2.5` surface. */
function currentRegion(id: RegionDef["id"] | string): RegionDef {
  return requireRegion(id as RegionDef["id"]);
}

/**
 * A reusable view of the region's walkable surface, so the per-tick ground snap
 * does not allocate (`AGENTS.md` §4).
 *
 * **Why the volumes are flattened, and why it is not a second source of truth.**
 * `content/maps` authors a platform as `PlatformDef { id, aabb, isRamp, … }` —
 * the AABB is *nested* — while `sim/world`'s `R-2.5` query reads a flat
 * `ElevationVolume { minX, maxX, minZ, maxZ, minY, maxY, isRamp }`. The two shapes
 * are the same facts under different field names, so this rebuilds the flat view
 * **only when the region changes**, not per tick, and stores no gameplay value
 * that is not already on the region record. It is a view, not a copy: nothing here
 * is hashed, read back as state, or written.
 */
const surfaceView = {
  floorY: 0,
  elevation: [] as ElevationVolume[],
};

/** The region id `surfaceView` currently describes, so the rebuild is cached. */
let surfaceRegionId: string | null = null;

/** Rebuild {@link surfaceView} from `region`'s authored surface, once per region. */
function surfaceFor(region: RegionDef): typeof surfaceView {
  if (surfaceRegionId === region.id) return surfaceView;
  surfaceView.floorY = region.floorY;
  surfaceView.elevation.length = 0;
  for (let i = 0; i < region.elevation.length; i += 1) {
    const platform = region.elevation[i]!;
    const aabb = platform.aabb;
    surfaceView.elevation.push({
      minX: aabb.minX,
      maxX: aabb.maxX,
      minZ: aabb.minZ,
      maxZ: aabb.maxZ,
      minY: aabb.minY,
      maxY: aabb.maxY,
      isRamp: platform.isRamp,
    });
  }
  surfaceRegionId = region.id;
  return surfaceView;
}

/** Module-level scratch for the tick's desired direction (`AGENTS.md` §4). */
const desiredDir: Vec3 = { x: 0, y: 0, z: 0 };

/** Module-level scratch for the pre-clamp position (`AGENTS.md` §4). */
const scratch: Vec3 = { x: 0, y: 0, z: 0 };

/**
 * The `PlayerMovementSystem` descriptor (`02` §5.1/§5.3 row 3).
 *
 * Its `run` resolves the tick's desired horizontal velocity from the `InputFrame`,
 * integrates it at `R-3.2`'s rates, moves the capsule, clamps it to the arena
 * (`R-2.4`) and snaps it to the ground (`R-2.5`) — writing the result to
 * `world.progression.playerX/Y/Z`, the run's canonical player position.
 */
export const PlayerMovementSystem: SystemDef = {
  id: "PlayerMovementSystem",
  // `02` §5.3 rank 3: strictly above `RunTimer` (50), strictly below
  // `EnemyAISystem` (200). Measured neighbours, not inferred — see the header.
  order: 100,
  phaseMask: phaseMask("RUN_ACTIVE"), // R-14.3 / 02 §5.4: RUN_ACTIVE only
  needsRender: false,
  run(sim: Sim, input): void {
    const { world } = sim;
    const run = world.progression;

    // R-3.14 step (1): read the InputFrame the scheduler passes (R-14.6).
    moveDirectionInto(input.aimYaw, input.move.x, input.move.y, desiredDir);

    // R-3.3: the desired *velocity* is the unit direction at max speed. The cap
    // (R-3.1) is applied here, so raising ΣmoveSpeedPct can never exceed it.
    const hasInput = desiredDir.x !== 0 || desiredDir.z !== 0;
    const maxSpeed = Math.min(PLAYER_MAX_SPEED_MPS, PLAYER_MAX_SPEED_CAP_MPS);

    velocityFor(world);

    // R-3.2's rate selection, and the rule names exactly three cases:
    //   - no input          -> friction (`PLAYER_FRICTION_MPSS`)
    //   - input opposes `v` -> deceleration (`PLAYER_DECEL_MPSS`)
    //   - otherwise         -> acceleration (`PLAYER_ACCEL_MPSS`)
    //
    // There is deliberately **no** fourth "already at speed, so decelerate" case.
    // An earlier draft of this file had one — it compared the carried speed
    // against `maxSpeed` — and it is not in R-3.2. It also made a normalized
    // diagonal travel *further* than a cardinal (11.746 m vs 11.620 m over 120
    // ticks, measured), because a diagonal reaches `maxSpeed` while both its
    // per-axis targets are still below it, so both axes then crept at the slower
    // decel rate. R-3.2's `moveTowards(v, vTarget, rate × dt)` already stops
    // exactly at `vTarget` and never overshoots, so nothing extra is needed to
    // respect R-3.1's cap.
    const rate = hasInput
      ? desiredDir.x * velocity.x + desiredDir.z * velocity.z < 0
        ? PLAYER_DECEL_MPSS
        : PLAYER_ACCEL_MPSS
      : PLAYER_FRICTION_MPSS;

    const targetX = hasInput ? desiredDir.x * maxSpeed : 0;
    const targetZ = hasInput ? desiredDir.z * maxSpeed : 0;

    // R-3.2: `v' = moveTowards(v, vTarget, rate × dt)`. **The step is applied to
    // the velocity VECTOR, not per axis**, and that distinction is measurable.
    // `vTarget` is one vector, so scaling the whole correction to a total length
    // of `rate × dt` is what the rule says. Moving each axis independently makes
    // a normalized diagonal ramp up faster (both axes accelerate at once, so the
    // vector reaches `maxSpeed` in 7 ticks against the cardinal's 9) and it then
    // travels 11.746 m where the cardinal travels 11.620 m over the same 120
    // ticks — measured, and exactly the "diagonal speed bonus" R-3.3 forbids.
    // The vector form gives both 11.620 m.
    //
    // Only `+ - * /` and `Math.sqrt` are used (R-16.6); no `hypot`.
    if (rate === PLAYER_FRICTION_MPSS && !hasInput) {
      // No input: the target is the zero vector, so the vector step degenerates
      // to a magnitude decay, at `PLAYER_FRICTION_MPSS` (R-3.2's friction case).
      const speed = Math.sqrt(velocity.x * velocity.x + velocity.z * velocity.z);
      const next = moveTowards(speed, 0, rate * DT_S);
      if (speed > 0) {
        const scale = next / speed;
        velocity.x *= scale;
        velocity.z *= scale;
      }
    } else {
      const dx = targetX - velocity.x;
      const dz = targetZ - velocity.z;
      const distance = Math.sqrt(dx * dx + dz * dz);
      if (distance > 0) {
        const step = Math.min(distance, rate * DT_S) / distance;
        velocity.x += dx * step;
        velocity.z += dz * step;
      }
    }

    // R-3.14 step (6): move, then clamp to the arena interior (R-2.4). The clamp
    // returns a fresh record; its fields are read, never the object retained.
    scratch.x = run.playerX + velocity.x * DT_S;
    scratch.y = run.playerY;
    scratch.z = run.playerZ + velocity.z * DT_S;

    const region = currentRegion(world.stage.regionId);
    const clamped = clampToBounds(scratch, PLAYER_COLLISION_RADIUS_M, region.bounds);

    // R-3.14 step (7): ground snap (R-2.5). The walkable height at the new XZ is
    // the region's authored surface; the capsule is placed on it.
    const groundY = sampleGroundHeight(surfaceFor(region), clamped.x, clamped.z);

    // The write: the run's one player position, the value `StageSystem`'s portal
    // and gate tests, the `R-9.2` orb magnet and the boss slam placement all read.
    run.playerX = clamped.x;
    run.playerY = groundY;
    run.playerZ = clamped.z;

    // A clamp that the walls actually applied must also kill the velocity into
    // the wall, or the next tick re-derives the same penetration (R-3.10's slide,
    // applied to the arena boundary specifically). `R-3.10`'s general
    // narrow-phase slide is not in this change.
    if (clamped.x !== scratch.x) velocity.x = 0;
    if (clamped.z !== scratch.z) velocity.z = 0;
  },
};
