/**
 * `spawn_fleeing_enemy` — the Gilded Imp effect (`01` R-19.7, R-19.8, R-19.13).
 *
 * **Start.** One request for the named enemy is placed on the R-11.15 ring with its
 * position drawn from `STREAM_EVENT` (R-19.4) and appended to the spawn request
 * buffer. The spawn drain (`BossStartSystem`, order 250) realises it at the start of
 * the next tick, before `RoundSystem` (1375) runs, so the first `tick` call finds the
 * entity in the `Enemy` store and records its handle in `world.round.eventImpHandle`.
 * If the request is refused (the buffer is full, the world is at the R-11.14
 * concurrency cap, no ring point is legal, or the record is unknown) no imp exists and the event runs its course with nothing to
 * catch.
 *
 * **Tick and end.** The imp is "killed" from the tick it enters its dying window or
 * leaves the entity table. The first time that is observed while the event is active
 * the effect banks the Essence (reason `roundEvent`, R-19.13), grants one boon (R-19.14)
 * and forgets the handle, so it pays once. At the event's end a handle that is still live and not dying
 * belongs to an imp that escaped: it is queued for despawn and pays nothing.
 */

import { impBoonForDraw } from "@/content/events";
import type { EnemyDefId } from "@/core/ids";
import { secondsToTicks } from "@/core/time";
import type { EntityHandle } from "@/core/ids";
import {
  Promotion,
  canSpawnUnderConcurrencyCap,
  difficulty,
  enemiesAlive,
  enemyDefForArchetypeCode,
  placeSpawn,
  roundWaveOf,
} from "../../spawn";
import { isDying } from "../../combat";
import type { HealthStore } from "../../combat";
import type { Sim } from "../../bootstrap";
import { dropOneFind } from "../../loot";
import { applyRunBuff, bankEssence } from "../../progression";
import {
  eventDurationTicks,
  numberParam,
  stringParam,
  type RoundEffectContext,
  type RoundEventEffect,
} from "./effect";

/** The `Enemy` store surface this effect reads. */
interface EnemyStoreView {
  slots(): Iterable<number>;
  archetypeCodeAt(index: number): number | undefined;
}

/** Whether the imp has been killed: it is dying, or it has left the entity table. */
function impIsDead(sim: Sim, handle: EntityHandle): boolean {
  const { world } = sim;
  if (!world.handles.isAlive(handle)) return true;
  const health = world.stores.byName.get("Health") as HealthStore | undefined;
  const record = health?.peek(handle);
  return record !== undefined && isDying(record, world.tick);
}

/**
 * `R-19.14` — grant one boon, drawn by weight from `STREAM_EVENT`: a timed buff, which a
 * second catch of the same boon refreshes, or one Lodestone dropped at the player's feet.
 */
function grantBoon(sim: Sim): void {
  const { world } = sim;
  const run = world.progression;
  const boon = impBoonForDraw(world.rng.STREAM_EVENT.nextFloat());
  if (boon.buff === null) {
    dropOneFind(world, sim.events, "lodestone", run.playerX, run.playerZ);
    return;
  }
  applyRunBuff(run, boon.buff.entries, boon.id, world.tick + secondsToTicks(boon.buff.durationS));
}

/** Bank the imp's Essence and grant its boon once if it has been killed. */
function resolveKill(ctx: RoundEffectContext): void {
  const { sim, def } = ctx;
  const { world } = sim;
  const handle = world.round.eventImpHandle;
  if (handle === null || !impIsDead(sim, handle)) return;
  world.round.eventImpHandle = null;
  const amount = numberParam(def, "essence");
  bankEssence(world.progression, "roundEvent", amount, {
    emit: (event) => sim.events.emit(event),
    tick: world.tick,
    x: world.progression.playerX,
    z: world.progression.playerZ,
  });
  grantBoon(sim);
}

/** Find the live entity the start step requested, by archetype, ascending slot. */
function discoverImp(ctx: RoundEffectContext): void {
  const { world } = ctx.sim;
  const store = world.stores.byName.get("Enemy") as EnemyStoreView | undefined;
  if (store === undefined) return;
  const wanted = stringParam(ctx.def, "enemyDefId");
  for (const slot of store.slots()) {
    const code = store.archetypeCodeAt(slot);
    if (code === undefined) continue;
    if (enemyDefForArchetypeCode(code)?.id !== wanted) continue;
    const handle = world.handles.handleAt(slot);
    if (!world.handles.isAlive(handle)) continue;
    world.round.eventImpHandle = handle;
    return;
  }
}

/**
 * Whether the imp's spawn request can be queued: the request buffer has room and the
 * world is under the `R-11.14` concurrency cap (the imp takes an `Enemy` row).
 */
function impCanSpawn(sim: Sim): boolean {
  const requests = sim.spawnScratch.requests;
  const at = requests.count;
  if (at >= requests.archetypeIds.length) return false;
  return canSpawnUnderConcurrencyCap(enemiesAlive(sim.world) + at);
}

export const spawnFleeingEnemyEffect: RoundEventEffect = {
  canStart(ctx: RoundEffectContext): boolean {
    return impCanSpawn(ctx.sim);
  },

  start(ctx: RoundEffectContext): void {
    const { sim, scratch, def } = ctx;
    const { world } = sim;
    const requests = sim.spawnScratch.requests;
    const at = requests.count;
    if (!impCanSpawn(sim)) return;
    const result = placeSpawn(
      scratch.placement,
      scratch.surface,
      world.progression.playerX,
      world.progression.playerZ,
      world.rng.STREAM_EVENT,
    );
    if (!result.ok) return;
    requests.archetypeIds[at] = stringParam(def, "enemyDefId") as EnemyDefId;
    requests.xs[at] = result.pos.x;
    requests.ys[at] = result.pos.y;
    requests.zs[at] = result.pos.z;
    requests.costs[at] = 0;
    requests.promotions[at] = Promotion.None;
    requests.usedAnchor[at] = result.usedAnchor;
    // R-19.7: the imp is scaled by D like any non-boss (R-11.6). It costs no budget, but
    // it is stamped with the D the director would use this tick (R-11.5).
    requests.ds[at] = difficulty({
      runTimeS: world.run.runTimeS,
      regionIndex: world.budget.regionIndex,
      playerLevel: world.progression.level,
      setting: world.difficultySetting,
      roundWave: roundWaveOf(world.budget.mode, world.stage.state, world.stage.waveIndex),
    });
    requests.count = at + 1;
  },

  tick(ctx: RoundEffectContext): void {
    const { round } = ctx.sim.world;
    if (round.eventTicksRemaining === eventDurationTicks(ctx.def)) discoverImp(ctx);
    resolveKill(ctx);
  },

  end(ctx: RoundEffectContext): void {
    resolveKill(ctx);
    const { world } = ctx.sim;
    const handle = world.round.eventImpHandle;
    if (handle === null) return;
    world.round.eventImpHandle = null;
    world.queues.destroy.destroy(handle);
  },
};
