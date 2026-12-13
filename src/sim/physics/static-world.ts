/**
 * `sim/physics/static-world` — the engine's static world for one region: its solid boxes as fixed
 * cuboid colliders, queried by character-controller slides, capsule feeler casts and sphere casts
 * (`DECISIONS.md` D-528, D-529, R-2.7, R-2.9, R-5.11, R-12.15). The player's axis step uses the
 * engine's broad phase for its candidate boxes and the rulebook's square-cornered contact in
 * double precision for the contact, without the engine's controller (D-550).
 *
 * **One world, three collision groups.** Obstacles and the generated solid-prop obstacles are
 * `STATIC`; raised platforms are `PLATFORM`; the four arena walls are `WALL`. A query names the
 * groups it sees. An enemy sees `STATIC` and `PLATFORM`, so it walks round a tall platform or rock
 * rather than through it; a player standing on one stays hittable because an attack's range is
 * measured to the support's edge (`enemy-attack-system`); a boss sees the same groups; a projectile sees all three; a slide or feeler never sees the
 * walls, because the arena clamp (R-2.4) is the boundary for a walker and "the arena edge alone
 * never blocks a ray" (R-12.15). No floor collider exists, so none can enter a mover's group.
 *
 * **What is in the world.** Exactly the region's `solidsFor` set, in its order: platforms first,
 * then obstacles in authored order with the generated solid-prop obstacles last
 * (`content/maps/props`), so collider creation order is authored order and a given region always
 * builds the same world (the engine's determinism needs identical insertion order). Ramps are not
 * colliders, and neither is an obstacle no taller than a step (a mover walks over it). Small props
 * are decoration and are not in the region's obstacles.
 *
 * **Inputs.** Every value handed to the engine comes from `+ - * /`, `sqrt` and comparisons over
 * region data and the caller's positions (R-16.6, D-528). This file uses no other `Math` function.
 *
 * **Hot path (`AGENTS.md` §4).** The engine's JS binding allocates a wrapper per call for its
 * vector, shape and result arguments, so a mover asks the engine only when its step can touch a
 * solid: a broad phase over the boxes' own extents, in preallocated arrays with no allocation,
 * answers "nothing within reach" with the plain clamped step, which is what the engine returns
 * when nothing touches the capsule. Inputs the binding accepts as targets are reused
 * (`computedMovement`, `contactCollider`); the vectors it takes by value are module-level scratch.
 */

import { MAX_STEP_HEIGHT_M } from "@/content/hazards";
import { clipByBox, type Bounds, type SolidSet } from "@/sim/world";
import { RAPIER, requirePhysics } from "./engine";

/** Collision groups. A collider's membership; a query's filter is the OR of the groups it sees. */
export const GROUP_STATIC = 0x0001;
export const GROUP_PLATFORM = 0x0002;
export const GROUP_WALL = 0x0004;
const GROUP_MOVER = 0x0008;

/** What a mover sees: obstacles, props and platform sides (an enemy walks round a tall rock). */
export const SEES_BOSS = GROUP_STATIC | GROUP_PLATFORM;
export const SEES_ENEMY = SEES_BOSS;
/** The player sees what a boss sees: obstacles, solid props and platform sides. */
export const SEES_PLAYER = SEES_BOSS;
/** What a projectile sees: everything solid, the arena walls included. */
export const SEES_PROJECTILE = GROUP_STATIC | GROUP_PLATFORM | GROUP_WALL;

const groups = (member: number, filter: number): number => ((member << 16) | filter) >>> 0;
const NOT_KINEMATIC_OR_SENSOR =
  RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;

/** Distance the controller keeps from a surface, metres. */
const SKIN_M = 0.01;
/** Narrowest tread the controller steps onto, metres. */
const STEP_MIN_WIDTH_M = 0.05;
/** Height of the boundary walls, metres. */
const WALL_HEIGHT_M = 8;
/** Push-out passes per move: one per overlapping face is enough in a box world. */
const PUSH_OUT_PASSES = 4;
/** A contact shallower than this is treated as degenerate for the push-out, metres. */
const PUSH_OUT_MIN_DEPTH_M = 1e-4;
/** A contact normal whose horizontal part is shorter than this is treated as vertical for the push-out. */
const PUSH_OUT_MIN_HORIZONTAL = 0.5;
/** Slack added to the player's broad-phase box so single-precision bounds never drop a box the exact sweep would clip, metres. */
const AABB_SLACK_M = 0.01;
/** Reach added to a capsule's radius when asking whether any box is near a step, metres. */
const BROAD_MARGIN_M = 0.1;
/** A vector whose components are read from `values[at]` to `values[at + 2]`. */
function readVector(
  values: Float64Array,
  at: number,
): { readonly x: number; readonly y: number; readonly z: number } {
  return {
    get x(): number {
      return values[at]!;
    },
    get y(): number {
      return values[at + 1]!;
    },
    get z(): number {
      return values[at + 2]!;
    },
  };
}

const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

interface Probe {
  readonly collider: RAPIER.Collider;
  readonly shape: RAPIER.Capsule;
}

/** The result of {@link StaticWorld.slide}. */
export interface SlideResult {
  x: number;
  z: number;
}

/** Footprints of the boxes in one group, as flat typed arrays for the broad phase. */
class Footprints {
  count = 0;
  private readonly minX: Float64Array;
  private readonly maxX: Float64Array;
  private readonly minZ: Float64Array;
  private readonly maxZ: Float64Array;

  constructor(capacity: number) {
    this.minX = new Float64Array(capacity);
    this.maxX = new Float64Array(capacity);
    this.minZ = new Float64Array(capacity);
    this.maxZ = new Float64Array(capacity);
  }

  add(minX: number, maxX: number, minZ: number, maxZ: number): void {
    this.minX[this.count] = minX;
    this.maxX[this.count] = maxX;
    this.minZ[this.count] = minZ;
    this.maxZ[this.count] = maxZ;
    this.count += 1;
  }

  /**
   * Whether any footprint grown by `radius` plus the broad phase's margin meets the rectangle
   * `[loX, hiX] x [loZ, hiZ]`. The caller passes the radius it was handed, not a sum it computed:
   * a double computed at the call site and passed on is boxed in a new heap number per call in the
   * mid compiler tier (16 B, measured), and the margin is added here instead.
   */
  near(loX: number, hiX: number, loZ: number, hiZ: number, radius: number): boolean {
    const reach = radius + SKIN_M + BROAD_MARGIN_M;
    for (let i = 0; i < this.count; i += 1) {
      if (
        hiX > this.minX[i]! - reach &&
        loX < this.maxX[i]! + reach &&
        hiZ > this.minZ[i]! - reach &&
        loZ < this.maxZ[i]! + reach
      ) {
        return true;
      }
    }
    return false;
  }
}

export class StaticWorld {
  private readonly world: RAPIER.World;
  private readonly controller: RAPIER.KinematicCharacterController;
  private readonly probes = new Map<number, Probe>();
  private readonly pos = { x: 0, y: 0, z: 0 };
  private readonly delta = { x: 0, y: 0, z: 0 };
  private readonly movement = { x: 0, y: 0, z: 0 };
  private readonly contact = new RAPIER.ShapeContact(
    0,
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 0 },
  );
  private readonly balls = new Map<number, RAPIER.Ball>();
  private readonly solids: SolidSet;
  /** Solid index of each box collider, by collider handle; probes and walls are absent. */
  private readonly solidOfCollider = new Map<number, number>();
  /** The collision group of each solid index (0 for a ramp or a walked-over obstacle). */
  private readonly groupOfSolid: Int32Array;
  /** The player's broad-phase result: solid indices, sorted ascending before use. */
  private readonly candidates: Int32Array;
  private candidateCount = 0;
  private candidateSees = 0;
  /**
   * The broad-phase box's centre and half-extents. The binding reads `x`, `y` and `z` off the
   * object it is handed; the values live in a typed array and the two objects read them through
   * getters, because a computed double stored into an object field is boxed in a new heap number
   * on every store (16 B each; five stores measured 80 B a call) and a typed-array store is not.
   */
  /**
   * The slide's running position along its axis. Held in a typed array, not a local: a local that
   * a non-inlined call's result also feeds becomes a tagged phi, and the double that enters it is
   * then boxed (16 B) on every call, even a call whose loop runs no iteration.
   */
  private readonly axisResult = new Float64Array(1);
  private readonly aabb = new Float64Array(6);
  private readonly aabbCentre = readVector(this.aabb, 0);
  private readonly aabbHalf = readVector(this.aabb, 3);
  private readonly collectCandidate = (collider: RAPIER.Collider): boolean => {
    const solid = this.solidOfCollider.get(collider.handle);
    if (solid !== undefined && (this.groupOfSolid[solid]! & this.candidateSees) !== 0) {
      this.candidates[this.candidateCount] = solid;
      this.candidateCount += 1;
    }
    return true;
  };
  private readonly staticBoxes: Footprints;
  private readonly platformBoxes: Footprints;
  /** How many boxes became colliders (platforms and obstacles, ramps excluded) plus the four walls. */
  readonly colliderCount: number;
  /** How many `slide` calls reached the engine rather than the broad phase's plain step (a test reads it). */
  engineSlides = 0;
  /** How many player steps asked the engine's broad phase, and how many candidate boxes it returned in all (a test reads them). */
  playerQueries = 0;
  playerCandidates = 0;

  /**
   * @param solids the region's `solidsFor` set: `platformCount` platforms first, then obstacles.
   * @param platformCount how many leading boxes are platforms (`region.elevation.length`).
   */
  constructor(solids: SolidSet, bounds: Bounds, platformCount: number) {
    requirePhysics();
    this.solids = solids;
    this.groupOfSolid = new Int32Array(solids.boxes.length);
    this.candidates = new Int32Array(solids.boxes.length);
    this.staticBoxes = new Footprints(solids.boxes.length);
    this.platformBoxes = new Footprints(solids.boxes.length);
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    let count = 0;
    for (let i = 0; i < solids.boxes.length; i += 1) {
      const b = solids.boxes[i]!;
      if (b.isRamp) continue;
      const platform = i < platformCount;
      // A step-height obstacle is walked over (R-2.5, `07` §5.1), so it is no collider.
      if (!platform && b.maxY - solids.floorY <= MAX_STEP_HEIGHT_M) continue;
      const group = platform ? GROUP_PLATFORM : GROUP_STATIC;
      this.groupOfSolid[i] = group;
      const handle = addBox(
        world,
        group,
        (b.minX + b.maxX) / 2,
        (b.minY + b.maxY) / 2,
        (b.minZ + b.maxZ) / 2,
        (b.maxX - b.minX) / 2,
        (b.maxY - b.minY) / 2,
        (b.maxZ - b.minZ) / 2,
      );
      this.solidOfCollider.set(handle, i);
      (platform ? this.platformBoxes : this.staticBoxes).add(b.minX, b.maxX, b.minZ, b.maxZ);
      count += 1;
    }
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cz = (bounds.minZ + bounds.maxZ) / 2;
    const hx = (bounds.maxX - bounds.minX) / 2;
    const hz = (bounds.maxZ - bounds.minZ) / 2;
    const hy = WALL_HEIGHT_M / 2;
    addBox(world, GROUP_WALL, bounds.minX - 0.5, hy, cz, 0.5, hy, hz + 1);
    addBox(world, GROUP_WALL, bounds.maxX + 0.5, hy, cz, 0.5, hy, hz + 1);
    addBox(world, GROUP_WALL, cx, hy, bounds.minZ - 0.5, hx + 1, hy, 0.5);
    addBox(world, GROUP_WALL, cx, hy, bounds.maxZ + 0.5, hx + 1, hy, 0.5);
    world.step(); // builds the query structure over the static set; the world is never stepped again
    const controller = world.createCharacterController(SKIN_M);
    controller.enableAutostep(MAX_STEP_HEIGHT_M, STEP_MIN_WIDTH_M, false);
    controller.setSlideEnabled(true);
    controller.setApplyImpulsesToDynamicBodies(false);
    this.world = world;
    this.controller = controller;
    this.colliderCount = count + 4;
  }

  /**
   * Move an upright capsule of `radius` and `height` standing on the floor from `(fromX, fromZ)`
   * toward `(toX, toZ)` among the groups `sees` names: a step that no box can touch is the plain
   * step; otherwise a capsule that already overlaps a collider is first pushed out along the
   * engine's contact normal, then the step slides along what it meets. The landing is inside the
   * bounds inset by the radius (R-2.4). Writes the landing point to `out`.
   */
  slide(
    bounds: Bounds,
    sees: number,
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    radius: number,
    height: number,
    out: SlideResult,
  ): SlideResult {
    if (!this.mayTouch(sees, fromX, fromZ, toX, toZ, radius)) {
      // Clamped in place, not through `clamp`: the mid compiler tier boxes each double it passes
      // to a call (16 B a call, measured on a loaded arm64 runner), and this path runs per enemy.
      const loX = bounds.minX + radius;
      const hiX = bounds.maxX - radius;
      out.x = toX < loX ? loX : toX > hiX ? hiX : toX;
      const loZ = bounds.minZ + radius;
      const hiZ = bounds.maxZ - radius;
      out.z = toZ < loZ ? loZ : toZ > hiZ ? hiZ : toZ;
      return out;
    }
    this.engineSlides += 1;
    const probe = this.probeFor(radius, height);
    const query = groups(GROUP_MOVER, sees);
    const centreY = height / 2;
    let x = fromX;
    let z = fromZ;
    for (let pass = 0; pass < PUSH_OUT_PASSES; pass += 1) {
      this.place(probe, x, centreY, z);
      const hit = this.world.intersectionWithShape(
        this.pos,
        IDENTITY,
        probe.shape,
        NOT_KINEMATIC_OR_SENSOR,
        query,
      );
      if (hit === null) break;
      const contact = probe.collider.contactCollider(hit, 0, this.contact);
      // The engine reports a capsule whose segment ends exactly on a box face as a touching
      // contact (zero depth, arbitrary normal) though it overlaps; a missing or non-penetrating
      // contact for a shape the query says intersects takes the side-face exit below.
      const depth = contact === null ? 0 : contact.distance;
      const nx = contact === null ? 0 : contact.normal1.x;
      const nz = contact === null ? 0 : contact.normal1.z;
      const horizontal = Math.sqrt(nx * nx + nz * nz);
      if (depth > -PUSH_OUT_MIN_DEPTH_M || horizontal < PUSH_OUT_MIN_HORIZONTAL) {
        // A mostly vertical or degenerate contact (a capsule deep inside a box, straddling its top,
        // or resting its segment end on a face): the horizontal part is noise, so leave by the
        // nearest side face of the cuboid the engine reported.
        const c = hit.translation();
        const he = (hit.shape as RAPIER.Cuboid).halfExtents;
        const dx = x - c.x;
        const dz = z - c.z;
        if (he.x - Math.abs(dx) <= he.z - Math.abs(dz)) {
          x = c.x + (dx < 0 ? -1 : 1) * (he.x + radius + SKIN_M);
        } else {
          z = c.z + (dz < 0 ? -1 : 1) * (he.z + radius + SKIN_M);
        }
      } else {
        // Moving along the horizontal part of the normal by depth / horizontal clears the depth.
        const along = depth / (horizontal * horizontal);
        x += nx * along;
        z += nz * along;
      }
    }
    this.place(probe, x, centreY, z);
    this.delta.x = toX - fromX;
    this.delta.y = 0;
    this.delta.z = toZ - fromZ;
    this.controller.computeColliderMovement(
      probe.collider,
      this.delta,
      RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC,
      query,
    );
    const m = this.controller.computedMovement(this.movement);
    out.x = clamp(x + m.x, bounds.minX + radius, bounds.maxX - radius);
    out.z = clamp(z + m.z, bounds.minZ + radius, bounds.maxZ - radius);
    return out;
  }

  /**
   * One axis-aligned step of the player's capsule, feet at `feetY`, from `(fromX, fromZ)` by
   * `(dx, dz)` (one of them zero), against the groups `sees` names. The contact is the rulebook's
   * (R-2.9, R-3.8, R-3.10): the capsule radius against each box expanded by that radius, a
   * square-cornered box, in double precision, which is the stock sweep's per-box clip
   * (`clipByBox`). The engine's broad phase picks the boxes: the colliders whose bounds meet the
   * step's swept, expanded box, sorted by solid index so no engine order reaches the result. The
   * engine's character controller is not used: its rounded capsule, skin and single-precision
   * landing are not this contact (`DECISIONS.md` D-550). No arena clamp (the caller clamps after
   * both axes, R-2.4) and no push-out. A box no higher than a step above the feet or wholly above
   * the head does not block (R-2.5). Ramps are the caller's. Returns whether the step was
   * shortened.
   */
  slidePlayerAxis(
    sees: number,
    fromX: number,
    feetY: number,
    fromZ: number,
    dx: number,
    dz: number,
    radius: number,
    height: number,
    out: SlideResult,
  ): boolean {
    const alongX = dx !== 0;
    const delta = alongX ? dx : dz;
    const start = alongX ? fromX : fromZ;
    const other = alongX ? fromZ : fromX;
    const axisResult = this.axisResult;
    const target = start + delta;
    axisResult[0] = target;
    if (delta !== 0) {
      const reach = radius + AABB_SLACK_M;
      let lo: number;
      let hi: number;
      if (delta < 0) {
        lo = target - reach;
        hi = start + reach;
      } else {
        lo = start - reach;
        hi = target + reach;
      }
      const halfY = height / 2 + AABB_SLACK_M;
      const box = this.aabb;
      box[1] = feetY + height / 2;
      box[4] = halfY;
      // Branches, not conditional expressions: `a ? (lo + hi) / 2 : other` joins a fresh double
      // with a boxed argument and allocates a heap number for the double (16 B, measured).
      if (alongX) {
        box[0] = (lo + hi) / 2;
        box[2] = other;
        box[3] = (hi - lo) / 2;
        box[5] = reach;
      } else {
        box[0] = other;
        box[2] = (lo + hi) / 2;
        box[3] = reach;
        box[5] = (hi - lo) / 2;
      }
      this.candidateCount = 0;
      this.candidateSees = sees;
      this.world.collidersWithAabbIntersectingAabb(
        this.aabbCentre,
        this.aabbHalf,
        this.collectCandidate,
      );
      const n = this.candidateCount;
      const c = this.candidates;
      for (let i = 1; i < n; i += 1) {
        const v = c[i]!;
        let k = i - 1;
        while (k >= 0 && c[k]! > v) {
          c[k + 1] = c[k]!;
          k -= 1;
        }
        c[k + 1] = v;
      }
      this.playerQueries += 1;
      this.playerCandidates += n;
      const axis = alongX ? "x" : "z";
      const boxes = this.solids.boxes;
      for (let i = 0; i < n; i += 1) {
        axisResult[0] = clipByBox(
          boxes[c[i]!]!,
          axis,
          start,
          other,
          feetY,
          delta,
          radius,
          height,
          MAX_STEP_HEIGHT_M,
          axisResult[0]!,
        );
      }
    }
    const result = axisResult[0]!;
    if (alongX) {
      out.x = result;
      out.z = fromZ + dz;
    } else {
      out.x = fromX + dx;
      out.z = result;
    }
    return result !== target;
  }

  /**
   * Whether an upright capsule swept from `(x, z)` by `(mx, mz)` along the floor meets a collider in
   * the groups `sees` names before `fraction` of the way (R-12.15: a feeler is clear when the
   * sweep covers the whole length, within a thousandth). The arena walls are not in a mover's
   * groups, so the arena edge alone never blocks one.
   */
  castCapsuleBlocked(
    sees: number,
    x: number,
    z: number,
    mx: number,
    mz: number,
    radius: number,
    height: number,
    fraction: number,
  ): boolean {
    if (!this.mayTouch(sees, x, z, x + mx, z + mz, radius)) return false;
    const probe = this.probeFor(radius, height);
    this.place(probe, x, height / 2, z);
    this.delta.x = mx;
    this.delta.y = 0;
    this.delta.z = mz;
    return (
      this.world.castShape(
        this.pos,
        IDENTITY,
        this.delta,
        probe.shape,
        0,
        fraction,
        true,
        NOT_KINEMATIC_OR_SENSOR,
        groups(GROUP_MOVER, sees),
      ) !== null
    );
  }

  /**
   * Whether a sphere of `radius` swept from `(fromX, y, fromZ)` to `(toX, y, toZ)` meets any solid,
   * the arena walls included (R-5.11: a projectile stops at a blocking prop or wall). The sweep is
   * the whole step, so a projectile cannot cross a collider thinner than its step.
   */
  castSphere(
    fromX: number,
    y: number,
    fromZ: number,
    toX: number,
    toZ: number,
    radius: number,
  ): boolean {
    this.pos.x = fromX;
    this.pos.y = y;
    this.pos.z = fromZ;
    this.delta.x = toX - fromX;
    this.delta.y = 0;
    this.delta.z = toZ - fromZ;
    const key = Math.round(radius * 1000);
    let shape = this.balls.get(key);
    if (shape === undefined) {
      shape = new RAPIER.Ball(radius);
      this.balls.set(key, shape);
    }
    // The velocity is the whole step and the time of impact is capped at 1: one step long.
    return (
      this.world.castShape(
        this.pos,
        IDENTITY,
        this.delta,
        shape,
        0,
        1,
        true,
        NOT_KINEMATIC_OR_SENSOR,
        groups(GROUP_MOVER, SEES_PROJECTILE),
      ) !== null
    );
  }

  /** Free the engine memory. After this the world must not be used. */
  dispose(): void {
    this.world.removeCharacterController(this.controller);
    this.world.free();
  }

  /** Whether any box in the groups `sees` names lies within a capsule's reach of the step. */
  private mayTouch(
    sees: number,
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    radius: number,
  ): boolean {
    const loX = fromX < toX ? fromX : toX;
    const hiX = fromX < toX ? toX : fromX;
    const loZ = fromZ < toZ ? fromZ : toZ;
    const hiZ = fromZ < toZ ? toZ : fromZ;
    if ((sees & GROUP_STATIC) !== 0 && this.staticBoxes.near(loX, hiX, loZ, hiZ, radius))
      return true;
    return (sees & GROUP_PLATFORM) !== 0 && this.platformBoxes.near(loX, hiX, loZ, hiZ, radius);
  }

  private place(probe: Probe, x: number, y: number, z: number): void {
    this.pos.x = x;
    this.pos.y = y;
    this.pos.z = z;
    probe.collider.setTranslation(this.pos);
  }

  /** One probe capsule per distinct size, created on first use; the probe never collides with another probe. */
  private probeFor(radius: number, height: number): Probe {
    const key = Math.round(radius * 1000) * 100000 + Math.round(height * 1000);
    let probe = this.probes.get(key);
    if (probe === undefined) {
      const half = Math.max(0.001, (height - 2 * radius) / 2);
      const collider = this.world.createCollider(
        RAPIER.ColliderDesc.capsule(half, radius).setCollisionGroups(groups(GROUP_MOVER, 0)),
      );
      probe = { collider, shape: collider.shape as RAPIER.Capsule };
      this.probes.set(key, probe);
    }
    return probe;
  }
}

function addBox(
  world: RAPIER.World,
  member: number,
  x: number,
  y: number,
  z: number,
  hx: number,
  hy: number,
  hz: number,
): number {
  return world.createCollider(
    RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setTranslation(x, y, z)
      .setCollisionGroups(groups(member, 0xffff)),
  ).handle;
}
