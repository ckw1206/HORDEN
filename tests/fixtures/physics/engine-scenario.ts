/**
 * `tests/fixtures/physics/engine-scenario` — a seeded all-engine workload used only to prove that
 * `@dimforge/rapier3d-deterministic-compat` gives bit-identical results across platforms
 * (`DECISIONS.md` D-527, R-16.5's physics artifact constraint, `docs/design/research/physics-engine-spike.md` §7).
 *
 * The engine is not part of the simulation tick in phase 1. This scenario builds a Rapier world
 * from a real region's solids and drives it with its own seeded inputs: a player character
 * controller, 250 kinematic enemy bodies, 900 projectile casts, 200 pickup sensors. It is read by
 * `tools/physics-hash-check.mjs` and by the in-process repeat test.
 *
 * Input rules (spike §7 risks): only `+ - * /`, `Math.sqrt`, `Math.floor`, `Math.min`/`max` and integer
 * arithmetic. No `Math.sin`/`cos`/`atan2`/`log`/`pow`/`tan`, no `Math.random`, no clock.
 */

import RAPIER from "@dimforge/rapier3d-deterministic-compat";
import { loadRegion } from "@/content/maps";
import { solidsFor } from "@/sim/world";

const DT_S = 1 / 60;
const GROUP_STATIC = 0x0001;
const GROUP_ENEMY = 0x0002;
const GROUP_PICKUP = 0x0004;
const GROUP_PLAYER = 0x0008;
const GROUP_FLOOR = 0x0010;
const groups = (member: number, filter: number): number => ((member << 16) | filter) >>> 0;

export const ENEMIES = 250;
export const PROJECTILES = 900;
export const PICKUPS = 200;
const REGION_ID = "region_verdant_outer";

/** FNV-1a 64 over the IEEE-754 bytes of doubles, as two 32-bit halves (no BigInt). */
class Fnv {
  hi = 0xcbf29ce4 | 0;
  lo = 0x84222325 | 0;
  private readonly view = new DataView(new ArrayBuffer(8));
  byte(b: number): void {
    this.lo ^= b;
    const ll = this.lo >>> 0;
    const hh = this.hi >>> 0;
    const carry = Math.floor((ll * 0x1b3) / 4294967296);
    this.lo = Math.imul(ll, 0x1b3) | 0;
    this.hi = (Math.imul(hh, 0x1b3) + Math.imul(ll, 0x100) + carry) | 0;
  }
  f64(v: number): void {
    this.view.setFloat64(0, v, true);
    for (let i = 0; i < 8; i += 1) this.byte(this.view.getUint8(i));
  }
  bytes(a: Uint8Array): void {
    for (let i = 0; i < a.length; i += 1) this.byte(a[i]!);
  }
  hex(): string {
    return (
      (this.hi >>> 0).toString(16).padStart(8, "0") + (this.lo >>> 0).toString(16).padStart(8, "0")
    );
  }
}

/** Integer LCG: `Math.imul` and shifts only. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface EngineScenario {
  /** Advance one fixed tick; returns the per-tick hash of every body, and a snapshot hash every `snapshotEvery` ticks. */
  step(): { readonly hash: string; readonly snapshot: string | null };
  free(): void;
}

/** Load the engine and install the mover (`initPhysics`); the scenario shares the one engine instance. */
export { initPhysics as initEngine } from "@/sim/physics";

/** Build the scenario. `initEngine()` must have resolved. `seed` selects the whole input sequence. */
export function createEngineScenario(seed: number, snapshotEvery = 60): EngineScenario {
  const region = loadRegion(REGION_ID as never)!;
  const solids = solidsFor(region);
  const b = region.bounds;
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = DT_S;
  const box = (x: number, y: number, z: number, hx: number, hy: number, hz: number): void => {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        .setTranslation(x, y, z)
        .setCollisionGroups(groups(GROUP_STATIC, 0xffff)),
    );
  };
  for (let i = 0; i < solids.boxes.length; i += 1) {
    const s = solids.boxes[i]!;
    if (s.isRamp) continue;
    box(
      (s.minX + s.maxX) / 2,
      (s.minY + s.maxY) / 2,
      (s.minZ + s.maxZ) / 2,
      (s.maxX - s.minX) / 2,
      (s.maxY - s.minY) / 2,
      (s.maxZ - s.minZ) / 2,
    );
  }
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const hx = (b.maxX - b.minX) / 2;
  const hz = (b.maxZ - b.minZ) / 2;
  box(b.minX - 0.5, 4, cz, 0.5, 4, hz + 1);
  box(b.maxX + 0.5, 4, cz, 0.5, 4, hz + 1);
  box(cx, 4, b.minZ - 0.5, hx + 1, 4, 0.5);
  box(cx, 4, b.maxZ + 0.5, hx + 1, 4, 0.5);
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(100, 1, 100)
      .setTranslation(0, -1, 0)
      .setCollisionGroups(groups(GROUP_FLOOR, 0xffff)),
  );
  world.step();

  const rnd = lcg(seed);
  const kcc = world.createCharacterController(0.01);
  kcc.enableAutostep(0.4, 0.05, false);
  kcc.enableSnapToGround(0.2);
  kcc.setSlideEnabled(true);
  kcc.setApplyImpulsesToDynamicBodies(false);

  const capsule = (): RAPIER.ColliderDesc => RAPIER.ColliderDesc.capsule(0.45, 0.4);
  const pBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0.85, 0),
  );
  const pCol = world.createCollider(
    capsule().setCollisionGroups(groups(GROUP_PLAYER, GROUP_STATIC | GROUP_FLOOR)),
    pBody,
  );
  let pvy = 0;

  const eBody: RAPIER.RigidBody[] = [];
  const eCol: RAPIER.Collider[] = [];
  const eSpeed = new Float64Array(ENEMIES);
  for (let i = 0; i < ENEMIES; i += 1) {
    const side = Math.floor(rnd() * 4);
    const t = (rnd() * 2 - 1) * 28;
    const x = side === 0 ? -30 : side === 1 ? 30 : t;
    const z = side === 2 ? -30 : side === 3 ? 30 : t;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x, 0.85, z),
    );
    eBody.push(body);
    eCol.push(
      world.createCollider(capsule().setCollisionGroups(groups(GROUP_ENEMY, GROUP_STATIC)), body),
    );
    eSpeed[i] = 2 + rnd() * 3;
  }

  const pickups: RAPIER.Collider[] = [];
  for (let i = 0; i < PICKUPS; i += 1) {
    pickups.push(
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.3)
          .setSensor(true)
          .setTranslation((rnd() * 2 - 1) * 55, 0.3, (rnd() * 2 - 1) * 55)
          .setCollisionGroups(groups(GROUP_PICKUP, GROUP_PLAYER)),
      ),
    );
  }
  world.step();

  const jx = new Float64Array(PROJECTILES);
  const jz = new Float64Array(PROJECTILES);
  const jvx = new Float64Array(PROJECTILES);
  const jvz = new Float64Array(PROJECTILES);
  const jlife = new Int32Array(PROJECTILES);
  for (let i = 0; i < PROJECTILES; i += 1) jlife[i] = i % 90;
  const ball = new RAPIER.Ball(0.15);
  const probe = new RAPIER.Ball(0.4);
  const IDENT = { x: 0, y: 0, z: 0, w: 1 };
  const V = { x: 0, y: 0, z: 0 };
  const POS = { x: 0, y: 0.85, z: 0 };
  const VEL = { x: 0, y: 0, z: 0 };
  const AIM_X = [1, 0.7, 0, -0.7, -1, -0.7, 0, 0.7];
  const AIM_Z = [0, 0.7, 1, 0.7, 0, -0.7, -1, -0.7];
  const FLAGS_WORLD =
    RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
  const clampX = (v: number): number => Math.min(Math.max(v, b.minX + 0.4), b.maxX - 0.4);
  const clampZ = (v: number): number => Math.min(Math.max(v, b.minZ + 0.4), b.maxZ - 0.4);
  const onEnemyOverlap = (): boolean => false;
  // Collected inside the query and moved after it: the callback runs while the query holds a borrow
  // of the collider set, so mutating a collider from it is unsafe.
  const picked: RAPIER.Collider[] = [];
  const onPickup = (c: RAPIER.Collider): boolean => {
    picked.push(c);
    return false;
  };

  let tick = 0;
  return {
    step() {
      const leg = Math.floor(tick / 150) % 8;
      const speed = 6 * DT_S;
      if (tick % 100 === 0) pvy = 7.7;
      pvy -= 20 * DT_S;
      const pt = pBody.translation();
      V.x = AIM_X[leg]! * speed;
      V.y = pvy * DT_S;
      V.z = AIM_Z[leg]! * speed;
      kcc.computeColliderMovement(
        pCol,
        V,
        RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC,
        groups(GROUP_PLAYER, GROUP_STATIC | GROUP_FLOOR),
      );
      const pm = kcc.computedMovement();
      if (kcc.computedGrounded()) pvy = 0;
      pBody.setNextKinematicTranslation({
        x: clampX(pt.x + pm.x),
        y: Math.max(pt.y + pm.y, 0.85),
        z: clampZ(pt.z + pm.z),
      });

      for (let i = 0; i < ENEMIES; i += 1) {
        const et = eBody[i]!.translation();
        let dx = pt.x - et.x;
        let dz = pt.z - et.z;
        const d = Math.sqrt(dx * dx + dz * dz) || 1;
        dx = (dx / d) * eSpeed[i]! * DT_S;
        dz = (dz / d) * eSpeed[i]! * DT_S;
        V.x = dx;
        V.y = 0;
        V.z = dz;
        kcc.computeColliderMovement(
          eCol[i]!,
          V,
          RAPIER.QueryFilterFlags.EXCLUDE_KINEMATIC,
          groups(GROUP_ENEMY, GROUP_STATIC),
        );
        const m = kcc.computedMovement();
        eBody[i]!.setNextKinematicTranslation({
          x: clampX(et.x + m.x),
          y: 0.85,
          z: clampZ(et.z + m.z),
        });
      }

      for (let i = 0; i < PROJECTILES; i += 1) {
        if (jlife[i] === 0) {
          const k = (tick + i) & 7;
          jx[i] = pt.x;
          jz[i] = pt.z;
          jvx[i] = AIM_X[k]! * 18;
          jvz[i] = AIM_Z[k]! * 18;
          jlife[i] = 90;
        }
        POS.x = jx[i]!;
        POS.z = jz[i]!;
        VEL.x = jvx[i]!;
        VEL.y = 0;
        VEL.z = jvz[i]!;
        const hit = world.castShape(
          POS,
          IDENT,
          VEL,
          ball,
          0,
          DT_S,
          true,
          FLAGS_WORLD,
          groups(0x8000, GROUP_STATIC | GROUP_FLOOR),
        );
        if (hit !== null) jlife[i] = 1;
        jx[i] = jx[i]! + jvx[i]! * DT_S;
        jz[i] = jz[i]! + jvz[i]! * DT_S;
        POS.x = jx[i]!;
        POS.z = jz[i]!;
        if ((i & 3) === (tick & 3)) {
          world.intersectionsWithShape(
            POS,
            IDENT,
            ball,
            onEnemyOverlap,
            RAPIER.QueryFilterFlags.EXCLUDE_FIXED | RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
          );
        }
        jlife[i] = jlife[i]! - 1;
      }

      POS.x = pt.x;
      POS.z = pt.z;
      world.intersectionsWithShape(
        POS,
        IDENT,
        probe,
        onPickup,
        RAPIER.QueryFilterFlags.EXCLUDE_SOLIDS,
        groups(GROUP_PLAYER, GROUP_PICKUP),
      );
      for (let i = 0; i < picked.length; i += 1) {
        picked[i]!.setTranslation({ x: (rnd() * 2 - 1) * 55, y: 0.3, z: (rnd() * 2 - 1) * 55 });
      }
      picked.length = 0;
      world.step();

      const h = new Fnv();
      const pp = pBody.translation();
      h.f64(pp.x);
      h.f64(pp.y);
      h.f64(pp.z);
      for (let i = 0; i < ENEMIES; i += 1) {
        const t = eBody[i]!.translation();
        h.f64(t.x);
        h.f64(t.z);
      }
      for (let i = 0; i < PROJECTILES; i += 1) {
        h.f64(jx[i]!);
        h.f64(jz[i]!);
      }
      for (let i = 0; i < PICKUPS; i += 1) {
        const t = pickups[i]!.translation();
        h.f64(t.x);
        h.f64(t.z);
      }
      let snapshot: string | null = null;
      if (snapshotEvery > 0 && tick % snapshotEvery === 0) {
        const s = new Fnv();
        s.bytes(world.takeSnapshot());
        snapshot = s.hex();
      }
      tick += 1;
      return { hash: h.hex(), snapshot };
    },
    free() {
      world.removeCharacterController(kcc);
      world.free();
    },
  };
}
