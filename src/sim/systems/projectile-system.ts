/**
 * `sim/systems/projectile-system` — the registered `ProjectileSystem`
 * (`02` §5.3 row 8, §5.4; `10-modules.md` §3.1's `sim/systems`
 * and `sim/combat`).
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
 * **Per-world state.** The store is the world's own `Projectile` store
 * (`world.stores.byName.get("Projectile")`, built by `sim/bootstrap`), so two
 * sims in one process never share projectile state and the `R-16.5` fold reads
 * the store the system writes (`02` §7.4). There is no per-system
 * `WeakMap`.
 *
 * **Resolver seams.** The step body holds two injected resolvers and this module
 * supplies them from world state. The unit-overlap resolver is built from
 * `R-2.10`'s grid (`fillProbeUnits`): a literal empty list would make
 * `resolveUnitHits` iterate nothing, `applyDamage` would never be called, and
 * **a projectile would pass through every enemy, including the final boss**.
 *
 * **World hits (`R-5.11`, `07` §5.5).** A projectile despawns when its sphere probe, swept over
 * the tick's move, enters an obstacle that blocks projectiles (the region's static grid, built
 * once per region record, prop colliders included) or when it leaves the arena bounds.
 * `worldHit` itself stays `false`: the world test is `worldBlocks`.
 *
 * **Hot-path discipline (`AGENTS.md` §4).** The body reuses one caller-owned
 * `CandidateBuffer` and one `ProbeUnit` list — both refilled in place per
 * projectile — and allocates nothing else on the hot path; the store's
 * `forEachLive` walks preallocated slots in ascending index.
 */

import { ARCHETYPE_STATS, ENEMY_DEFS } from "@/content/enemies";
import { loadRegion } from "@/content/maps";
import { segmentHitsProjectileBlocker, staticSetFor } from "../world";
import { idx, type EntityHandle } from "@/core/ecs";
import type { World } from "../bootstrap";
import type { Sim } from "../bootstrap";
import {
  PROJECTILE_PROBE_RADIUS_M,
  createDamageInstance,
  ProjectileStore,
  stepProjectile,
} from "../combat";
import { hitSetHas } from "../combat/projectiles";
import type { CapsuleXZ, Projectile, ProjectileStepContext } from "../combat";
import { BOUNCE_RANGE_M } from "@/content/classes";
import { createCandidateBuffer } from "../spatial";
import { playerHandleOf } from "../player";
import { abilityCritBonus, stampPlayerDamage } from "./ability-damage";
import {
  arrowAttributeActingOn,
  arrowAttributeBounceDamageMult,
} from "../abilities/arrow-attribute";
import { rebuildSpatialHash } from "./collision-system";
import { phaseMask, type SystemDef } from "./system-def";

/** The projectile store for `world`, read from the world's own store set. */
export function projectileStoreFor(world: World): ProjectileStore {
  const store = world.stores.byName.get("Projectile");
  if (store === undefined) {
    throw new Error(
      'sim: world.stores.byName has no "Projectile" store (sim/bootstrap buildStores)',
    );
  }
  return store as ProjectileStore;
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
    //
    // The context's `unitsInProbe` array is refilled in place before each
    // projectile's step, because the probe is centred on the *current*
    // projectile's position: one list cached for the whole walk would be the
    // first projectile's neighbours applied to every other (the exact class of
    // stale-scratch defect M4 found in the snapshot publisher).
    const ctx = stepContext(sim);
    store.forEachLive((projectile) => {
      fillProbeUnits(sim, projectile);
      const reason = stepProjectile(projectile, ctx);
      if (reason !== null) store.despawn(projectile);
    });
  },
};

/**
 * Build the `R-5.8` step context for one projectile.
 *
 * **Why `unitsInProbe` is a live list.** The world holds `Enemy` and `Transform`
 * stores, so the probe list must reflect them: a literal `[]` would mean a
 * projectile's `resolveUnitHits` iterated an empty list every tick, `applyDamage`
 * would never be called, and **a projectile would pass through every enemy in the
 * game**, including the final boss.
 *
 * The body holds the resolver seam and this function is the supplier, which is the
 * shape the module docstring declares.
 *
 * **The probe ordering is `R-2.11`'s.** `unitsInProbe` is built from the grid's
 * `queryRadius`, which returns handles **deduplicated and ascending by entity
 * index**, and `resolveUnitHits` relies on that order for its ascending hit-set
 * insertion. Nothing here reorders or sorts for a gameplay result.
 */
/** The step's world test for the loaded region, or `undefined` with no authored region. */
function worldBlocksOf(
  stage: { readonly regionId?: string } | undefined,
): ProjectileStepContext["worldBlocks"] {
  if (stage?.regionId === undefined) return undefined;
  const region = loadRegion(stage.regionId as Parameters<typeof loadRegion>[0]);
  if (region === undefined) return undefined;
  const built = staticSetFor(region);
  return (ax, ay, az, bx, by, bz, r) =>
    segmentHitsProjectileBlocker(built, ax, ay, az, bx, by, bz, r);
}

function arenaBoundsOf(
  stage: { readonly regionId?: string } | undefined,
): ProjectileStepContext["arenaBounds"] {
  if (stage?.regionId === undefined) return undefined;
  return loadRegion(stage.regionId as Parameters<typeof loadRegion>[0])?.bounds;
}

function stepContext(sim: Sim): ProjectileStepContext {
  return {
    capsuleCentreOf: (handle) => capsuleCentreOf(sim, handle),
    // Filled in place by `fillProbeUnits` immediately before each projectile's
    // step: the probe is centred on that projectile, so the list is a per-fire
    // value rather than a per-tick one. The array is stable, so the step reads it
    // with no further allocation (`AGENTS.md` §4).
    unitsInProbe: probeUnits,
    worldHit: false,
    worldBlocks: worldBlocksOf(sim.world.stage as { readonly regionId?: string } | undefined),
    arenaBounds: arenaBoundsOf(sim.world.stage as { readonly regionId?: string } | undefined),
    bounceTarget: (projectile) => nearestUnhitEnemy(sim, projectile),
    bounceDamageMult: (projectile) => attributeBounceDamageMult(sim, projectile),
    ownerCentre: (projectile) => ownerCentreOf(sim, projectile),
    applyDamage: (projectile, target) => {
      const instance = createDamageInstance();
      instance.sourceHandle = projectile.ownerHandle;
      instance.targetHandle = target;
      instance.abilityId = projectile.abilityId;
      instance.element = projectile.damage.element;
      instance.tick = sim.world.tick;
      instance.baseDamage = projectile.damage.baseDamage;
      // R-6.1/R-6.2/R-6.3: a player projectile carries the player's flat adds,
      // the one multiplicative pool and the clamped crit stats from the run's
      // modifiers; an enemy projectile carries the neutral values (the pipeline
      // rolls crit once, from STREAM_COMBAT, when `critEligible`).
      if (projectile.ownerFaction === "player") {
        const abilityId = projectile.abilityId;
        stampPlayerDamage(
          sim,
          instance,
          projectile.damage.element,
          abilityId === null ? 0 : abilityCritBonus(sim, abilityId),
          null,
        );
      }
      instance.critEligible = projectile.damage.critEligible;
      instance.bypassShield = projectile.damage.bypassShield;
      sim.world.queues.damage.enqueue(instance);
    },
  };
}

/**
 * The probe list the step context carries, allocated **once for the module** and
 * refilled in place for every projectile.
 *
 * A module-level array rather than per-context state because the context is built
 * once per tick while this list is written once per projectile: making it a field
 * of a per-tick context would still be one shared list, and hoisting it here just
 * states that plainly. It holds only `{handle, capsule}` values that are fully
 * overwritten each fill, so nothing stale can survive a refill
 * (`AGENTS.md` §4's safe-reset rule for reused scratch).
 */
const probeUnits: ProbeUnit[] = [];

/** The reusable broad-phase buffer the probe query fills. */
const probeBuffer = createCandidateBuffer();

/**
 * Refill `probeUnits` with the units whose capsule may overlap `projectile`'s
 * probe this tick, ascending by entity index (`R-2.11`, `R-5.11`, `R-2.10`).
 *
 * **The broad phase is `R-2.10`'s grid**, not a full-store scan: one
 * `queryRadius` around the projectile's XZ position with radius
 * `probeRadius + maxCapsuleRadius`, which returns candidates deduplicated and
 * ascending by index. The narrow phase (`sphereOverlapsCapsuleXZ`) then runs on
 * those candidates only, inside `stepProjectile`'s `resolveUnitHits`.
 *
 * **Which units are candidates.** Only entities with an `Enemy` row whose faction
 * opposes the projectile's owner (`R-2.8`), matching `R-6.11`: a player
 * projectile damages enemies, an enemy projectile damages the player. The player,
 * pickups and terrain are not unit targets of a projectile.
 *
 * **Living units only (`R-7.6`).** `rebuildSpatialHash` already excludes a DYING
 * or invulnerable entity from the grid — its collider is disabled — so a corpse in
 * its death window cannot be hit a second time, and it is not re-checked here.
 *
 */
function fillProbeUnits(sim: Sim, projectile: Projectile): void {
  probeUnits.length = 0;
  const enemy = sim.world.stores.byName.get("Enemy") as
    { get(index: number): Record<string, number> | undefined } | undefined;
  if (enemy === undefined) return;
  const transform = sim.world.stores.byName.get("Transform") as
    { get(index: number): Record<string, number> | undefined } | undefined;
  if (transform === undefined) return;

  // The widest capsule any archetype declares bounds the broad phase, so a large
  // enemy is found by the same query that finds a small one; the narrow phase
  // then rejects the ones the projectile does not actually reach.
  sim.world.spatialHash.queryRadius(
    projectile.position.x,
    projectile.position.z,
    projectile.probeRadius + WIDEST_CAPSULE_RADIUS,
    probeBuffer,
  );

  const entries = probeBuffer.entries;
  const targetsPlayer = projectile.ownerFaction === "enemy";
  for (let i = 0; i < probeBuffer.length; i += 1) {
    const entry = entries[i]!;
    const row = enemy.get(idx(entry.handle));
    if (row === undefined) continue;
    // `R-2.8`/`R-6.11`: only units of the faction this projectile opposes.
    // `Enemy.faction`: 0 = enemy, 1 = player-aligned (02 §4.4).
    const isEnemyFaction = (row["faction"] ?? 0) === 0;
    if (isEnemyFaction === targetsPlayer) continue;
    const transformRow = transform.get(idx(entry.handle));
    probeUnits.push({
      handle: entry.handle,
      capsule: {
        x: transformRow?.["x"] ?? entry.x,
        z: transformRow?.["z"] ?? entry.z,
        radius: archetypeCapsuleRadius(row["archetypeId"] ?? -1),
      },
    });
  }
}

/** Reused result of {@link ownerCentreOf}; the caller reads it before the next call. */
const ownerCentre = { x: 0, y: 0, z: 0 };

/**
 * `R-21.7` — where the projectile's owner is. The player has no `Transform` row, so its
 * position is the run's (`progression.playerX/Y/Z`); any other owner reads its row.
 */
function ownerCentreOf(
  sim: Sim,
  projectile: Projectile,
): { x: number; y: number; z: number } | null {
  if (projectile.ownerHandle !== playerHandleOf(sim.world)) {
    return capsuleCentreOf(sim, projectile.ownerHandle);
  }
  const run = sim.world.progression;
  ownerCentre.x = run.playerX;
  ownerCentre.y = run.playerY;
  ownerCentre.z = run.playerZ;
  return ownerCentre;
}

/**
 * `R-21.16` — the bounce damage factor of the arrow attribute acting on `projectile`'s ability,
 * or 1 when none acts on it.
 */
function attributeBounceDamageMult(sim: Sim, projectile: Projectile): number {
  const attribute = arrowAttributeActingOn(
    sim.world.progression.appliedCounts,
    sim.world.playerClass,
    projectile.abilityId,
  );
  return attribute === null ? 1 : arrowAttributeBounceDamageMult(attribute);
}

/** The broad-phase buffer the bounce search fills (separate from the probe's). */
const bounceBuffer = createCandidateBuffer();

/**
 * `R-21.6` — the nearest living enemy within `BOUNCE_RANGE_M` of `projectile` (its hit point)
 * that it has not hit. Candidates come from the grid ascending by entity index and only a
 * strictly nearer one replaces the best, so the lowest index wins a tie. The faction test is
 * the probe's (`R-2.8`). The grid holds no unit that is `DYING` (`R-7.6`).
 */
function nearestUnhitEnemy(sim: Sim, projectile: Projectile): EntityHandle | null {
  const enemy = sim.world.stores.byName.get("Enemy") as
    { get(index: number): Record<string, number> | undefined } | undefined;
  if (enemy === undefined) return null;
  const px = projectile.position.x;
  const pz = projectile.position.z;
  sim.world.spatialHash.queryRadius(px, pz, BOUNCE_RANGE_M, bounceBuffer);
  const targetsPlayer = projectile.ownerFaction === "enemy";
  let best: EntityHandle | null = null;
  let bestD2 = BOUNCE_RANGE_M * BOUNCE_RANGE_M;
  const entries = bounceBuffer.entries;
  for (let i = 0; i < bounceBuffer.length; i += 1) {
    const entry = entries[i]!;
    const row = enemy.get(idx(entry.handle));
    if (row === undefined) continue;
    if (((row["faction"] ?? 0) === 0) === targetsPlayer) continue;
    if (hitSetHas(projectile.hitHandles, entry.handle)) continue;
    const dx = entry.x - px;
    const dz = entry.z - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 > bestD2) continue;
    if (best !== null && d2 === bestD2) continue;
    best = entry.handle;
    bestD2 = d2;
  }
  return best;
}

/**
 * `R-11.2`'s capsule radius for the catalogue index the `Enemy` store's
 * `archetypeId` names, from a table computed once at module load so the hot path
 * is an array index.
 *
 * An unknown index falls back to the projectile probe radius rather than to an
 * invented enemy size. It keeps the projection total; a genuinely missing row is
 * already a load-time content error (`11` §5.2, `archetypeStatRow`'s diagnostic).
 */
function archetypeCapsuleRadius(archetypeId: number): number {
  const cached = ARCHETYPE_CAPSULE_RADII[archetypeId];
  return cached === undefined ? PROJECTILE_PROBE_RADIUS_M : cached;
}

/** `R-11.2`'s capsule radius per catalogue index, in `ENEMY_DEFS` order. */
const ARCHETYPE_CAPSULE_RADII: readonly number[] = ENEMY_DEFS.map((def) => {
  const stat = ARCHETYPE_STATS.get(def.id);
  return stat?.capsule.radius ?? def.stats.capsule.radius;
});

/**
 * The widest `R-11.2` capsule radius in the catalogue. The broad-phase query uses
 * it so no enemy is missed by a query sized to a narrower archetype.
 */
const WIDEST_CAPSULE_RADIUS: number = ARCHETYPE_CAPSULE_RADII.reduce(
  (widest, radius) => (radius > widest ? radius : widest),
  PROJECTILE_PROBE_RADIUS_M,
);

/** The capsule-centre of `handle` for a homing steer, or `null` if unknown. */
function capsuleCentreOf(
  sim: Sim,
  handle: EntityHandle,
): { x: number; y: number; z: number } | null {
  const transform = sim.world.stores.byName.get("Transform") as
    { get(index: number): Record<string, number> | undefined } | undefined;
  const row = transform?.get(idx(handle));
  if (row === undefined) return null;
  return { x: row.x ?? 0, y: row.y ?? 0, z: row.z ?? 0 };
}
