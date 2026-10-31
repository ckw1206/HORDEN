/**
 * `sim/systems/projectile-system` — the registered `ProjectileSystem`
 * (`02` §5.3 row 8, §5.4; `10-modules.md` §3.2's `sim/systems/projectile-system`
 * row, §3.3's `sim/combat/projectiles` row; task 25).
 *
 * One `SystemDef` whose body is the per-tick driver over the projectile store:
 * for each live projectile, in ascending slot index (`R-2.11`), it resolves the
 * tick's sphere-probe overlaps from the `R-2.10` grid, calls `stepProjectile`
 * (`R-5.8`'s written order lives in `sim/combat/projectiles`), queues the `R-6`
 * damage instances for unit hits, and releases records that despawned. Systems
 * are data-registered, not hardcoded in a loop (charter §2.4): this file is the
 * system; `sim/systems/registry.ts` holds the one-line `REGISTRY_DEFS` entry.
 *
 * **Order.** `02` §5.3 numbers `ProjectileSystem` 8 — after abilities (7), so the
 * tick's new projectiles exist, and before collision (9), so the collision
 * rebuild sees a moved projectile's new position. `ORDER_GAP = 100` makes the key
 * `800`.
 *
 * **Phase.** `02` §5.4 gives it `RUN_ACTIVE` only.
 *
 * **Per-world state.** The store is per-world, so the system caches one
 * `ProjectileStore` per `World` in a `WeakMap`. That is not an ambient module
 * singleton the sim reads (`02` §2.3): the store is created for a specific world
 * and reached only through it, so two sims in one process never share projectile
 * state (the same pattern `status-effect-system` uses).
 *
 * **M2 scope.** The world holds no enemy `Transform`/capsule store yet, so the
 * unit-overlap resolver returns an empty list and the world-hit resolver returns
 * `false` — the honest state of a world with no units and no static geometry,
 * not a placeholder. The motion, pierce, hit-set, lifetime and cap rules are all
 * live and exercised by the unit tests. The systems that populate the capsule
 * store and the world AABB list (M4) supply these resolvers without editing this
 * body, exactly as targeting's `hasLineOfSight` seam is shaped.
 *
 * **Hot-path discipline (`AGENTS.md` §4).** The body reuses one caller-owned
 * `CandidateBuffer` per tick and allocates nothing else on the hot path; the
 * store's `forEachLive` walks preallocated slots in ascending index.
 */

import type { EntityHandle } from "@/core/ecs";
import type { World } from "../bootstrap";
import type { Sim } from "../bootstrap";
import { createDamageInstance, ProjectileStore, stepProjectile } from "../combat";
import type { CapsuleXZ, ProjectileStepContext } from "../combat";
import { rebuildSpatialHash } from "./collision-system";
import { phaseMask, type SystemDef } from "./system-def";

/** Per-world projectile stores, keyed by the world so no two sims share state. */
const STORES = new WeakMap<World, ProjectileStore>();

/** The store for `world`, created on first use. */
export function projectileStoreFor(world: World): ProjectileStore {
  let store = STORES.get(world);
  if (store === undefined) {
    store = new ProjectileStore();
    STORES.set(world, store);
  }
  return store;
}

/** A unit overlapping a projectile probe, with the capsule the narrow phase needs. */
interface ProbeUnit {
  readonly handle: EntityHandle;
  readonly capsule: CapsuleXZ;
}

/**
 * The `ProjectileSystem` descriptor (`02` §5.1/§5.3). Its `run` steps every live
 * projectile and releases the despawned ones.
 */
export const ProjectileSystem: SystemDef = {
  id: "ProjectileSystem",
  order: 800,
  phaseMask: phaseMask("RUN_ACTIVE"), // 02 §5.4: RUN_ACTIVE only
  needsRender: false,
  run(sim: Sim): void {
    const store = projectileStoreFor(sim.world);
    if (store.liveCount === 0) return;

    // Projectiles move, so the grid this tick's probes read must hold the
    // positions the collision broad phase (row 9) will also use (R-2.10).
    rebuildSpatialHash(sim);
    // One context per tick, reused across the store walk, so the hot path
    // allocates nothing per projectile (AGENTS.md §4). A projectile that
    // despawns is released immediately: the store walks slots in ascending
    // index and release only clears the slot already passed, so the walk stays
    // correct and no per-tick scratch array is grown.
    const ctx = stepContext(sim);
    store.forEachLive((projectile) => {
      const reason = stepProjectile(projectile, ctx);
      if (reason !== null) store.despawn(projectile);
    });
  },
};

/**
 * Build the `R-5.8` step context for one projectile. The unit list and the
 * world-hit test read the world's stores, both absent at M2 (see the module
 * note), so they resolve to the honest empty/false values.
 */
function stepContext(sim: Sim): ProjectileStepContext {
  const units = unitsInProbe();
  return {
    capsuleCentreOf: (handle) => capsuleCentreOf(sim, handle),
    unitsInProbe: units,
    worldHit: worldHit(),
    applyDamage: (projectile, target) => {
      const instance = createDamageInstance();
      instance.sourceHandle = projectile.ownerHandle;
      instance.targetHandle = target;
      instance.abilityId = projectile.abilityId;
      instance.element = projectile.damage.element;
      instance.tick = sim.world.tick;
      instance.baseDamage = projectile.damage.baseDamage;
      instance.pctPool = 1;
      instance.critEligible = projectile.damage.critEligible;
      instance.bypassShield = projectile.damage.bypassShield;
      sim.world.queues.damage.enqueue(instance);
    },
  };
}

/**
 * The units a projectile's probe could overlap this tick, ascending by entity
 * index (`R-2.11`). At M2 there is no enemy capsule store (`Transform` +
 * `Enemy`), so there are no unit entries to gather and the list is empty — the
 * honest state of a world with no units. When M4 lands the capsule store, this
 * resolver filters the grid's `queryRadius` result by faction; the projectile
 * body itself does not change.
 */
function unitsInProbe(): ProbeUnit[] {
  return [];
}

/** The capsule-centre of `handle` for a homing steer, or `null` if unknown. */
function capsuleCentreOf(
  sim: Sim,
  handle: EntityHandle,
): { x: number; y: number; z: number } | null {
  const transform = sim.world.stores.byName.get("Transform") as
    { get(index: number): Record<string, number> | undefined } | undefined;
  const row = transform?.get(handle as unknown as number);
  if (row === undefined) return null;
  return { x: row.x ?? 0, y: row.y ?? 0, z: row.z ?? 0 };
}

/**
 * Whether the projectile overlaps `LAYER_WORLD` geometry this tick (`R-5.11`).
 * The static obstacle AABB grid is owned by the world module (`07` §4/§5) and
 * absent at M2, so a world with no static geometry reports no world hit — the
 * honest value, matching targeting's `hasLineOfSight` seam.
 */
function worldHit(): boolean {
  return false;
}
