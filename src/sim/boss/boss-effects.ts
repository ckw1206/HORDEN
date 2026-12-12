/**
 * `sim/boss/boss-effects` — what a boss's mechanics do to the world (`R-12.8`,
 * `R-12.11`, `R-12.12`).
 *
 * Two realisations live here, both fed by state the arena and the move scheduler
 * already track:
 *
 * - **A slam eruption** (`R-12.8`): when a `slamZone` hazard's wind-up has drained,
 *   the player standing inside its radius takes the hazard's damage, scaled by the
 *   boss damage multiplier of `R-12.11`. Radius tests compare squared distances and
 *   include the boundary, so the result involves no square root.
 * - **An add pack** (`R-12.8`, `R-12.12`): the adds the summon caps granted become
 *   spawn requests around the boss (`./boss-adds`).
 *
 * Damage goes through the one damage queue, so the pipeline's defences, shields and
 * invulnerability apply to a slam exactly as they do to any enemy hit.
 */

import type { EntityHandle } from "@/core/ecs";
import { idx } from "@/core/ecs";
import { BOSS_ADD_RING_M, BOSS_SLAM_ZONE_ABILITY_ID } from "@/content/bosses";
import type { Sim } from "../bootstrap";
import { createDamageInstance } from "../combat";
import { LIVING_PLAYER_SCRATCH, collectLivingPlayers, coPlayerCount } from "../player";
import { Promotion } from "../spawn";
import type { ActiveHazard } from "./arena-mechanics";
import { appendAddRequests } from "./boss-adds";
import type { BossEncounter } from "./boss-encounter";
import { bossDamageMult } from "./boss-scaling";
import type { BossTransformView } from "./boss-movement";

/** The world's `Transform` store as the boss mover reads it, if the world has one. */
export function transformViewOf(sim: Sim): BossTransformView | undefined {
  return sim.world.stores.byName.get("Transform") as BossTransformView | undefined;
}

/** Reused position scratch; fully rewritten before every read. */
const centreScratch = { x: 0, z: 0 };

/**
 * `R-12.12` — turn `granted` adds into spawn requests on a ring around the boss.
 * `archetypeId` is the record's `addsEnemyDefId` unless the mechanic names one.
 * Returns how many requests the buffer accepted.
 */
export function realiseAdds(
  sim: Sim,
  bossHandle: EntityHandle,
  encounter: BossEncounter,
  granted: number,
  archetypeId: string,
  ringM: number = BOSS_ADD_RING_M,
): number {
  if (granted <= 0) return 0;
  const transform = transformViewOf(sim);
  if (transform === undefined || !transform.xzOf(idx(bossHandle), centreScratch)) return 0;
  return appendAddRequests(
    sim.spawnScratch.requests,
    archetypeId,
    granted,
    centreScratch.x,
    centreScratch.z,
    ringM,
    encounter.difficulty,
    Promotion.None,
  );
}

/**
 * `R-12.8` / `R-12.11` — resolve one erupted hazard against the player. Enqueues a
 * damage instance and returns `true` when the player stands within the hazard's
 * radius, `false` (and enqueues nothing) otherwise or when the hazard deals none.
 */
export function resolveEruption(
  sim: Sim,
  bossHandle: EntityHandle,
  encounter: BossEncounter,
  hazard: ActiveHazard,
  playerX: number,
  playerZ: number,
): boolean {
  if (!(hazard.damage > 0)) return false;
  // D-672: every living player standing in the radius is hit; a solo run tests its one player at
  // the position the caller passed, exactly as before.
  const run = sim.world.progression;
  let hit = false;
  const living =
    coPlayerCount(run) === 0 ? 0 : collectLivingPlayers(sim.world, encounter.playerHandle);
  const total = coPlayerCount(run) === 0 ? 1 : living;
  for (let i = 0; i < total; i += 1) {
    const view = coPlayerCount(run) === 0 ? null : LIVING_PLAYER_SCRATCH[i]!;
    const x = view === null ? playerX : view.x;
    const z = view === null ? playerZ : view.z;
    const dx = x - hazard.x;
    const dz = z - hazard.z;
    if (dx * dx + dz * dz > hazard.radiusM * hazard.radiusM) continue;

    const instance = createDamageInstance();
    instance.sourceHandle = bossHandle;
    instance.targetHandle = (view === null ? encounter.playerHandle : view.handle) as EntityHandle;
    instance.abilityId = BOSS_SLAM_ZONE_ABILITY_ID;
    instance.element = hazard.element;
    instance.tick = sim.world.tick;
    instance.baseDamage = hazard.damage * bossDamageMult(encounter.difficulty);
    instance.pctPool = 1;
    instance.critEligible = false;
    instance.bypassShield = false;
    instance.ignoresAttackerPools = false;
    sim.world.queues.damage.enqueue(instance);
    hit = true;
  }
  return hit;
}
