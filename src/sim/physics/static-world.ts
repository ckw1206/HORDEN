/**
 * `sim/physics/static-world` — the engine's static world for one region: its solid boxes as fixed
 * cuboid colliders, queried by character-controller slides and sphere casts (`DECISIONS.md` D-528,
 * R-2.7, R-2.9, R-5.11).
 *
 * **What is in the world.** Exactly the region's `solidsFor` set, in its order: platforms first,
 * then obstacles in authored order with the generated solid-prop obstacles last
 * (`content/maps/props`), so collider creation order is authored order and a given region always
 * builds the same world (the engine's determinism needs identical insertion order). Ramps are not
 * colliders: a ramp is a walkable surface, and its side is not a wall. Small props are decoration
 * and are not in the region's obstacles. The four boundary walls are colliders too, so a cast stops
 * at the arena edge (R-2.4).
 *
 * **Inputs.** Every value handed to the engine comes from `+ - * /`, `sqrt` and comparisons over
 * region data and the caller's positions (R-16.6, D-528). This file uses no other `Math` function.
 *
 * **Allocation.** The engine's JS binding returns a vector or a hit object from several calls; this
 * module reuses its own input vectors and keeps the rest at one allocation per call. A caller on a
 * hot path wraps this module in a pre-sized pool before the engine is wired into the tick.
 */

import type { Bounds, SolidSet } from "@/sim/world";
import { RAPIER, requirePhysics } from "./engine";

/** Collision groups: static geometry, and the movers that collide with it. */
const GROUP_STATIC = 0x0001;
const GROUP_MOVER = 0x0002;
const groups = (member: number, filter: number): number => ((member << 16) | filter) >>> 0;
const STATIC_ONLY = groups(GROUP_MOVER, GROUP_STATIC);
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
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

interface Probe {
  readonly collider: RAPIER.Collider;
  readonly radius: number;
  readonly height: number;
}

/** The result of {@link StaticWorld.slide}. */
export interface SlideResult {
  x: number;
  z: number;
}

export class StaticWorld {
  private readonly world: RAPIER.World;
  private readonly controller: RAPIER.KinematicCharacterController;
  private readonly probes = new Map<number, Probe>();
  private readonly pos = { x: 0, y: 0, z: 0 };
  private readonly delta = { x: 0, y: 0, z: 0 };
  private readonly ball = new Map<number, RAPIER.Ball>();
  /** How many boxes became colliders (platforms and obstacles, ramps excluded). */
  readonly colliderCount: number;

  constructor(solids: SolidSet, bounds: Bounds) {
    requirePhysics();
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    let count = 0;
    for (let i = 0; i < solids.boxes.length; i += 1) {
      const b = solids.boxes[i]!;
      if (b.isRamp) continue;
      addBox(
        world,
        (b.minX + b.maxX) / 2,
        (b.minY + b.maxY) / 2,
        (b.minZ + b.maxZ) / 2,
        (b.maxX - b.minX) / 2,
        (b.maxY - b.minY) / 2,
        (b.maxZ - b.minZ) / 2,
      );
      count += 1;
    }
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cz = (bounds.minZ + bounds.maxZ) / 2;
    const hx = (bounds.maxX - bounds.minX) / 2;
    const hz = (bounds.maxZ - bounds.minZ) / 2;
    const hy = WALL_HEIGHT_M / 2;
    addBox(world, bounds.minX - 0.5, hy, cz, 0.5, hy, hz + 1);
    addBox(world, bounds.maxX + 0.5, hy, cz, 0.5, hy, hz + 1);
    addBox(world, cx, hy, bounds.minZ - 0.5, hx + 1, hy, 0.5);
    addBox(world, cx, hy, bounds.maxZ + 0.5, hx + 1, hy, 0.5);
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
   * toward `(toX, toZ)`: a capsule that already overlaps a collider is first pushed out along the
   * engine's contact normal, then the step slides along what it meets, then it lands inside the
   * bounds inset by the radius (R-2.4). Writes the landing point to `out`.
   */
  slide(
    bounds: Bounds,
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
    radius: number,
    height: number,
    out: SlideResult,
  ): SlideResult {
    const probe = this.probeFor(radius, height);
    const centreY = height / 2;
    let x = fromX;
    let z = fromZ;
    for (let pass = 0; pass < PUSH_OUT_PASSES; pass += 1) {
      this.place(probe, x, centreY, z);
      const hit = this.world.intersectionWithShape(
        this.pos,
        IDENTITY,
        probe.collider.shape,
        NOT_KINEMATIC_OR_SENSOR,
        STATIC_ONLY,
      );
      if (hit === null) break;
      const contact = probe.collider.contactCollider(hit, 0);
      if (contact === null || contact.distance >= 0) break;
      const nx = contact.normal1.x;
      const nz = contact.normal1.z;
      const len = Math.sqrt(nx * nx + nz * nz);
      if (len < 1e-6) {
        // A vertical contact normal (a capsule deep inside a tall box): leave by the nearest side
        // face of the cuboid the engine reported.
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
        x += (nx / len) * contact.distance;
        z += (nz / len) * contact.distance;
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
      STATIC_ONLY,
    );
    const m = this.controller.computedMovement();
    out.x = clamp(x + m.x, bounds.minX + radius, bounds.maxX - radius);
    out.z = clamp(z + m.z, bounds.minZ + radius, bounds.maxZ - radius);
    return out;
  }

  /**
   * Whether a sphere of `radius` swept from `(fromX, y, fromZ)` to `(toX, y, toZ)` meets static
   * geometry (R-5.11: a projectile stops at a blocking prop or wall). The sweep is the whole step,
   * so a projectile cannot cross a collider thinner than its step.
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
    let shape = this.ball.get(key);
    if (shape === undefined) {
      shape = new RAPIER.Ball(radius);
      this.ball.set(key, shape);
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
        STATIC_ONLY,
      ) !== null
    );
  }

  /** Free the engine memory. After this the world must not be used. */
  dispose(): void {
    this.world.removeCharacterController(this.controller);
    this.world.free();
  }

  private place(probe: Probe, x: number, y: number, z: number): void {
    this.pos.x = x;
    this.pos.y = y;
    this.pos.z = z;
    probe.collider.setTranslation(this.pos);
  }

  /** One probe capsule per distinct size; created on first use, in call order, so reused deterministically. */
  private probeFor(radius: number, height: number): Probe {
    const key = Math.round(radius * 1000) * 100000 + Math.round(height * 1000);
    let probe = this.probes.get(key);
    if (probe === undefined) {
      const half = Math.max(0.001, (height - 2 * radius) / 2);
      const collider = this.world.createCollider(
        RAPIER.ColliderDesc.capsule(half, radius).setCollisionGroups(STATIC_ONLY),
      );
      probe = { collider, radius, height };
      this.probes.set(key, probe);
    }
    return probe;
  }
}

function addBox(
  world: RAPIER.World,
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
      .setCollisionGroups(groups(GROUP_STATIC, GROUP_MOVER | GROUP_STATIC)),
  );
}
