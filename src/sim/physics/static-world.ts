/**
 * `sim/physics/static-world` — the engine's static world for one region: its solid boxes as fixed
 * cuboid colliders, queried by character-controller slides, capsule feeler casts and sphere casts
 * (`DECISIONS.md` D-528, D-529, R-2.7, R-2.9, R-5.11, R-12.15).
 *
 * **One world, three collision groups.** Obstacles and the generated solid-prop obstacles are
 * `STATIC`; raised platforms are `PLATFORM`; the four arena walls are `WALL`. A query names the
 * groups it sees. An enemy sees `STATIC` only, so a platform's side does not stop it and a player
 * standing on one stays reachable (D-529); a boss sees `STATIC` and `PLATFORM` (the stock boss
 * path is blocked by platform sides); a projectile sees all three; a slide or feeler never sees the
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

import type { Bounds, SolidSet } from "@/sim/world";
import { RAPIER, requirePhysics } from "./engine";

/** Collision groups. A collider's membership; a query's filter is the OR of the groups it sees. */
export const GROUP_STATIC = 0x0001;
export const GROUP_PLATFORM = 0x0002;
export const GROUP_WALL = 0x0004;
const GROUP_MOVER = 0x0008;

/** What a mover sees: an enemy sees obstacles and props; a boss also sees platform sides. */
export const SEES_ENEMY = GROUP_STATIC;
export const SEES_BOSS = GROUP_STATIC | GROUP_PLATFORM;
/** The player sees what a boss sees: obstacles, solid props and platform sides. */
export const SEES_PLAYER = SEES_BOSS;
/** What a projectile sees: everything solid, the arena walls included. */
export const SEES_PROJECTILE = GROUP_STATIC | GROUP_PLATFORM | GROUP_WALL;

const groups = (member: number, filter: number): number => ((member << 16) | filter) >>> 0;
const NOT_KINEMATIC_OR_SENSOR =
  RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;

/** Distance the controller keeps from a surface, metres. */
const SKIN_M = 0.01;
/** Highest step a mover climbs without a jump (`MAX_STEP_HEIGHT_M`, R-2.5). */
const STEP_M = 0.4;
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
/**
 * A step the engine shortens by less than this is not blocked: the engine works in single
 * precision, so a free step differs from the double-precision plan by about a millionth, and a
 * tenth of a millimetre is far below any wall's skin.
 */
const BLOCK_EPS_M = 1e-4;
/** Reach added to a capsule's radius when asking whether any box is near a step, metres. */
const BROAD_MARGIN_M = 0.1;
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

  /** Whether any footprint grown by `reach` meets the rectangle `[loX, hiX] x [loZ, hiZ]`. */
  near(loX: number, hiX: number, loZ: number, hiZ: number, reach: number): boolean {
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
  private readonly staticBoxes: Footprints;
  private readonly platformBoxes: Footprints;
  /** How many boxes became colliders (platforms and obstacles, ramps excluded) plus the four walls. */
  readonly colliderCount: number;
  /** How many `slide` calls reached the engine rather than the broad phase's plain step (a test reads it). */
  engineSlides = 0;

  /**
   * @param solids the region's `solidsFor` set: `platformCount` platforms first, then obstacles.
   * @param platformCount how many leading boxes are platforms (`region.elevation.length`).
   */
  constructor(solids: SolidSet, bounds: Bounds, platformCount: number) {
    requirePhysics();
    this.staticBoxes = new Footprints(solids.boxes.length);
    this.platformBoxes = new Footprints(solids.boxes.length);
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    let count = 0;
    for (let i = 0; i < solids.boxes.length; i += 1) {
      const b = solids.boxes[i]!;
      if (b.isRamp) continue;
      const platform = i < platformCount;
      // A step-height obstacle is walked over (R-2.5, `07` §5.1), so it is no collider.
      if (!platform && b.maxY - solids.floorY <= STEP_M) continue;
      addBox(
        world,
        platform ? GROUP_PLATFORM : GROUP_STATIC,
        (b.minX + b.maxX) / 2,
        (b.minY + b.maxY) / 2,
        (b.minZ + b.maxZ) / 2,
        (b.maxX - b.minX) / 2,
        (b.maxY - b.minY) / 2,
        (b.maxZ - b.minZ) / 2,
      );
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
    controller.enableAutostep(STEP_M, STEP_MIN_WIDTH_M, false);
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
      out.x = clamp(toX, bounds.minX + radius, bounds.maxX - radius);
      out.z = clamp(toZ, bounds.minZ + radius, bounds.maxZ - radius);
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
   * `(dx, dz)`: the controller slides along what it meets and stops short of a wall by its skin,
   * climbing an edge no higher than a step. There is no arena clamp (the caller applies it after
   * both axes, R-2.4) and no push-out (the player is never placed inside a solid). The landing is
   * exactly `from + delta` when the engine reports no blocking of at least {@link BLOCK_EPS_M}, so
   * a step beside a solid that does not touch it is the plain step. Returns whether the step was
   * blocked. Only height `feetY` and above is tested: a surface under the feet is the ground, which
   * the caller reads from the analytic support height.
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
    out.x = fromX + dx;
    out.z = fromZ + dz;
    if (!this.mayTouch(sees, fromX, fromZ, out.x, out.z, radius)) return false;
    this.engineSlides += 1;
    const probe = this.probeFor(radius, height);
    this.place(probe, fromX, feetY + height / 2, fromZ);
    this.delta.x = dx;
    this.delta.y = 0;
    this.delta.z = dz;
    this.controller.computeColliderMovement(
      probe.collider,
      this.delta,
      RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC,
      groups(GROUP_MOVER, sees),
    );
    const m = this.controller.computedMovement(this.movement);
    const shortX = dx - m.x;
    const shortZ = dz - m.z;
    if (
      shortX < BLOCK_EPS_M &&
      shortX > -BLOCK_EPS_M &&
      shortZ < BLOCK_EPS_M &&
      shortZ > -BLOCK_EPS_M
    ) {
      return false;
    }
    out.x = fromX + m.x;
    out.z = fromZ + m.z;
    return true;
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
    const reach = radius + SKIN_M + BROAD_MARGIN_M;
    if ((sees & GROUP_STATIC) !== 0 && this.staticBoxes.near(loX, hiX, loZ, hiZ, reach))
      return true;
    return (sees & GROUP_PLATFORM) !== 0 && this.platformBoxes.near(loX, hiX, loZ, hiZ, reach);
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
): void {
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setTranslation(x, y, z)
      .setCollisionGroups(groups(member, 0xffff)),
  );
}
