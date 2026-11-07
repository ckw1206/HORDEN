/**
 * `hazard_rain` — the Star Fall effect (`01` R-19.7, R-19.8, R-19.4).
 *
 * Every `intervalS` from the event's start one star is placed at a uniform point in a
 * disc around the player (angle `2π × u₁`, distance `placeRadiusM × sqrt(u₂)`, both
 * draws from `STREAM_EVENT`), rejected like R-11.15 (outside the arena, inside an
 * obstacle; up to `SPAWN_PLACEMENT_MAX_TRIES`, else the interval is skipped). A placed
 * star is an entity with a `Transform` row and a `TelegraphStarted` event
 * (`telegraphKind: "starfall"`); its handle is `world.round.eventTelegraphHandle`, and
 * at most one is in flight.
 *
 * **Impact tick.** It is not stored: a placement at tick `p` sets
 * `eventNextStarTick = p + interval`, so while a telegraph is live its impact is at
 * `eventNextStarTick - interval + telegraph`. Everything the step needs is therefore in
 * hashed state.
 *
 * **Impact.** One Lightning damage instance with no attacker (an environmental hit,
 * `07` §6.4) is queued for the player and for every `Enemy` row within the impact
 * radius, ascending entity index; the damage pipeline resolves them. Then
 * `shardOrbCount` XP orbs appear at the centre, and a `STREAM_EVENT` roll against
 * `healGlobeChance` is made (R-19.7). The telegraph entity is released.
 *
 * **End.** A telegraph still in flight is released with no damage and no pickups.
 */

import { ELITE_HEAL_AMOUNT, SPAWN_PLACEMENT_MAX_TRIES } from "@/content/balance";
import { idx } from "@/core/ecs";
import type { EntityHandle } from "@/core/ids";
import { secondsToTicks } from "@/core/time";
import type { Sim } from "../../bootstrap";
import { createDamageInstance, type HealthStore, type TransformStore } from "../../combat";
import { isDying } from "../../combat";
import { spawnHealGlobe, spawnXpOrbs } from "../../progression";
import { withinBounds } from "../../spawn";
import { numberParam, type RoundEffectContext, type RoundEventEffect } from "./effect";

/** The `Enemy` store surface a star impact reads. */
interface EnemyPresence {
  has(index: number): boolean;
}

/** The `Player` store surface that names the player entity. */
interface PlayerRows {
  forEachRow(fn: (index: number) => void): void;
}

/** The first `Player` row's handle, or `null` when the world has none. */
function playerHandleOf(sim: Sim): EntityHandle | null {
  const store = sim.world.stores.byName.get("Player") as PlayerRows | undefined;
  if (store === undefined) return null;
  let slot = -1;
  store.forEachRow((index) => {
    if (slot < 0) slot = index;
  });
  return slot < 0 ? null : sim.world.handles.handleAt(slot);
}

/** Queue one environmental Lightning hit on `target` (R-19.7, `07` §6.4). */
function queueStarDamage(sim: Sim, target: EntityHandle, amount: number): void {
  const instance = createDamageInstance();
  instance.sourceHandle = null;
  instance.targetHandle = target;
  instance.abilityId = null;
  instance.element = "Lightning";
  instance.tick = sim.world.tick;
  instance.baseDamage = amount;
  instance.pctPool = 1;
  instance.critEligible = false;
  instance.bypassShield = false;
  instance.ignoresAttackerPools = true;
  sim.world.queues.damage.enqueue(instance);
}

/** Release the telegraph entity and tell render it is gone. */
function releaseTelegraph(sim: Sim): void {
  const { world } = sim;
  const handle = world.round.eventTelegraphHandle;
  if (handle === null) return;
  world.round.eventTelegraphHandle = null;
  if (world.handles.free(handle)) {
    sim.events.emit({ kind: "EntityDespawned", tick: world.tick, handle });
  }
}

/** Try to find a legal star point; writes it to `scratch.star` and returns whether it did. */
function findStarPoint(ctx: RoundEffectContext): boolean {
  const { sim, scratch, def } = ctx;
  const { world } = sim;
  const rng = world.rng.STREAM_EVENT;
  const radius = numberParam(def, "placeRadiusM");
  const surface = scratch.surface;
  for (let attempt = 0; attempt < SPAWN_PLACEMENT_MAX_TRIES; attempt += 1) {
    const angle = 2 * Math.PI * rng.nextFloat();
    const distance = radius * Math.sqrt(rng.nextFloat());
    const x = world.progression.playerX + Math.cos(angle) * distance;
    const z = world.progression.playerZ + Math.sin(angle) * distance;
    if (!withinBounds(x, z, 0, surface.bounds)) continue;
    let blocked = false;
    for (let i = 0; i < surface.obstacles.length; i += 1) {
      const box = surface.obstacles[i]!;
      if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;
    scratch.star.x = x;
    scratch.star.z = z;
    return true;
  }
  return false;
}

/** Place a star, or skip this interval when no point is legal. */
function placeStar(ctx: RoundEffectContext): void {
  const { sim, scratch, def } = ctx;
  const { world } = sim;
  const interval = secondsToTicks(numberParam(def, "intervalS"));
  world.round.eventNextStarTick = world.tick + interval;
  if (!findStarPoint(ctx)) return;

  const transform = world.stores.byName.get("Transform") as TransformStore | undefined;
  if (transform === undefined) return;
  const handle = world.handles.alloc();
  transform.place(idx(handle), scratch.star, 0);
  world.round.eventTelegraphHandle = handle;
  sim.events.emit({
    kind: "TelegraphStarted",
    tick: world.tick,
    handle,
    telegraphKind: "starfall",
    windupTicks: secondsToTicks(numberParam(def, "telegraphS")),
  });
}

/** Resolve a star's impact: damage, shards, the heal-globe roll, then release. */
function impact(ctx: RoundEffectContext): void {
  const { sim, scratch, def } = ctx;
  const { world } = sim;
  const telegraph = world.round.eventTelegraphHandle;
  if (telegraph === null) return;
  const transform = world.stores.byName.get("Transform") as TransformStore | undefined;
  const row = transform?.get(idx(telegraph));
  if (row !== undefined) {
    const x = row["x"] as number;
    const z = row["z"] as number;
    const radius = numberParam(def, "impactRadiusM");
    const damage = numberParam(def, "impactDamage");

    const player = playerHandleOf(sim);
    if (player !== null) {
      const dx = world.progression.playerX - x;
      const dz = world.progression.playerZ - z;
      if (dx * dx + dz * dz <= radius * radius) queueStarDamage(sim, player, damage);
    }

    const enemies = world.stores.byName.get("Enemy") as EnemyPresence | undefined;
    const health = world.stores.byName.get("Health") as HealthStore | undefined;
    if (enemies !== undefined) {
      const found = world.spatialHash.queryRadius(x, z, radius, scratch.candidates);
      for (let i = 0; i < found.length; i += 1) {
        const entry = found.entries[i]!;
        if (entry.handle === telegraph || !enemies.has(idx(entry.handle))) continue;
        const record = health?.peek(entry.handle);
        if (record !== undefined && isDying(record, world.tick)) continue;
        queueStarDamage(sim, entry.handle, damage);
      }
    }

    spawnXpOrbs(
      world.progression,
      "basic",
      world.stage.regionIndex,
      numberParam(def, "shardOrbCount"),
      x,
      z,
    );
    // R-19.7's heal-globe roll: a success leaves a heal globe at the impact point. A
    // certain chance passes and an impossible one fails without a draw (R-9.3's gate).
    const chance = numberParam(def, "healGlobeChance");
    const roll = chance >= 1 || (chance > 0 && world.rng.STREAM_EVENT.nextFloat() < chance);
    if (roll) spawnHealGlobe(world.progression, ELITE_HEAL_AMOUNT, x, z);
  }
  releaseTelegraph(sim);
}

export const hazardRainEffect: RoundEventEffect = {
  start(ctx: RoundEffectContext): void {
    const { world } = ctx.sim;
    world.round.eventNextStarTick = world.tick + secondsToTicks(numberParam(ctx.def, "intervalS"));
    world.round.eventTelegraphHandle = null;
  },

  tick(ctx: RoundEffectContext): void {
    const { world } = ctx.sim;
    const { round } = world;
    if (round.eventTelegraphHandle !== null) {
      const interval = secondsToTicks(numberParam(ctx.def, "intervalS"));
      const windup = secondsToTicks(numberParam(ctx.def, "telegraphS"));
      if (world.tick >= round.eventNextStarTick - interval + windup) impact(ctx);
    } else if (world.tick >= round.eventNextStarTick) {
      placeStar(ctx);
    }
  },

  end(ctx: RoundEffectContext): void {
    releaseTelegraph(ctx.sim);
    ctx.sim.world.round.eventNextStarTick = 0;
  },
};
