/**
 * `sim/abilities/behaviors/dispatch` — the per-tick driver that turns "these
 * instances are ready" (`sim/abilities/firing`) into the effects the behaviour
 * registry produces (`04` §4.2/§4.4, `R-5.3`, `R-5.5`, `R-5.8`; L2).
 *
 * **What this does.** `AbilitySystem` ticks cooldowns and selects ready
 * instances (`planFires`); without a dispatcher no behaviour would ever be invoked,
 * so the player could not damage anything and `R-1.11(a)`'s victory path would be
 * unreachable. This module is that half — it resolves each ready instance's def, supplies the
 * factory context, invokes the behaviour, and returns the anchor that behaviour
 * reports.
 *
 * **One dispatch, in the registry (`04` §4.4).** This module never compares a
 * `deliveryKind`. It resolves the instance's def and asks the registry for that
 * kind's factory, which is the only place the mapping exists — so a new behaviour
 * still needs no edit here.
 *
 * **Hot path (`AGENTS.md` §4).** Every scratch object this path needs is
 * caller-owned and reused: the {@link ProjectileEmission} record and the
 * {@link ProjectileBehaviorContext} are both built **once per world** by
 * {@link createFireScratch} and mutated in place, and the spawn template and fan
 * array they point at are reused inside them. The per-tick body allocates
 * nothing.
 *
 * **Determinism (`AGENTS.md` §4).** Passes through to the behaviour, which draws
 * `R-5.10`'s fan from `STREAM_COMBAT` in ascending projectile-index order.
 * Nothing here reads a wall clock, an unseeded RNG, or an iteration order outside
 * `R-2.11`'s ascending entity index.
 */

import type { AbilityDef } from "@/content/abilities";
import type { AbilityDefId } from "@/core/ids";
import { NULL_HANDLE } from "@/core/ecs";
import { heartwoodProjectileAddMax } from "@/sim/heartwoods";
import { TUNING_PROJECTILE_ADD_MAX } from "../tunings";
import { createSpawnTemplate, type MutableProjectileSpawn } from "@/sim/combat/projectile-store";
import type { FireAim } from "../targeting-side";
import { createAbilityStats, type AbilityStats } from "../stats";
import { createAreaFire, type AreaFire } from "./area";
import type { Behavior } from "./behavior";
import type { BehaviorRegistry } from "./registry";
import { behaviorFactoryFor, createBehaviorRegistry } from "./registry";
import type { ProjectileBehaviorContext, ProjectileEmission } from "./projectile";
import { PRODUCTION_BEHAVIOR_TABLE } from "./table";

/**
 * The behaviour registry the sim uses in production. Built once from the table;
 * immutable and shared, so it is not per-world state.
 */
const PRODUCTION_REGISTRY: BehaviorRegistry = createBehaviorRegistry(PRODUCTION_BEHAVIOR_TABLE);

/** The production registry, for a caller that needs the real dispatch table. */
export function productionBehaviorRegistry(): BehaviorRegistry {
  return PRODUCTION_REGISTRY;
}

/**
 * The per-world scratch a fire reuses, so the per-tick path allocates nothing
 * (`AGENTS.md` §4). Built once per world by {@link createFireScratch}.
 *
 * `emission` and `context` are **stable objects** mutated in place: the behaviour
 * factory is handed `context` on every fire and reads `context.emission` for the
 * current values, so neither record is rebuilt per tick.
 */
export interface FireScratch {
  /** Reused `R-5.10` fan angles, ascending projectile index. */
  readonly spreadAngles: number[];
  /** Reused spawn template; the store copies from it and retains no reference. */
  readonly spawnTemplate: MutableProjectileSpawn;
  /** Reused emission record, mutated per fire. */
  readonly emission: ProjectileEmission;
  /** Reused factory context, mutated per fire. Its `def` is set per instance. */
  readonly context: ProjectileBehaviorContext;
  /** Reused muzzle/aim record, filled by `resolveFireAim` per fire. */
  readonly aim: FireAim;
  /** Reused per-fire inputs for the area delivery kinds. */
  readonly area: AreaFire;
  /** Reused level-scaled numbers for the instance being fired (`04` §6.1). */
  readonly stats: AbilityStats;
}

/**
 * Build the per-world fire scratch, sizing the fan array from the catalogue's
 * largest declared `projectileCount` (at least 1, so `emitSpread` always has room
 * for a single-projectile ability).
 *
 * Allocation happens here and only here: this is called at run start, never from
 * the fixed-timestep path.
 */
export function createFireScratch(defs: readonly AbilityDef[]): FireScratch {
  // The fan is sized for the widest count any def reaches at its top level.
  let widest = 1;
  for (let i = 0; i < defs.length; i += 1) {
    const def = defs[i]!;
    let count = def.projectileCount;
    for (let t = 0; t < def.upgradeTrack.length; t += 1) {
      count += def.upgradeTrack[t]!.projectileCountAdd ?? 0;
    }
    if (count > widest) widest = count;
  }
  // `R-22.7`: a heartwood may add projectiles to the basic attack on top of its track.
  const spreadAngles = new Array<number>(
    widest + heartwoodProjectileAddMax() + TUNING_PROJECTILE_ADD_MAX,
  ).fill(0);
  const spawnTemplate = createSpawnTemplate();

  // The emission record is complete here — every field points at real reused
  // storage — so nothing downstream needs an `undefined` placeholder or a cast.
  const emission: ProjectileEmission = {
    store: null,
    ownerHandle: NULL_HANDLE,
    originX: 0,
    originY: 0,
    originZ: 0,
    aimRad: 0,
    stream: null,
    homingTarget: null,
    spreadAngles,
    spawnTemplate,
  };

  const area = createAreaFire();
  const stats = createAbilityStats();
  const context: ProjectileBehaviorContext = {
    defId: "" as AbilityDefId,
    def: defs[0]!,
    emission,
    stats,
    area,
  };

  const aim: FireAim = {
    ownerHandle: null,
    originX: 0,
    originY: 0,
    originZ: 0,
    aimRad: 0,
    homingTarget: null,
  };

  return { spreadAngles, spawnTemplate, emission, context, aim, area, stats };
}

/** Per-world scratch, keyed weakly so two sims never share one (`02` §2.3). */
const scratchByWorld = new WeakMap<object, FireScratch>();

/**
 * The scratch for `world`, created on first use from `defs` and reused
 * thereafter. A world whose scratch was published with {@link setFireScratch}
 * uses that one.
 */
export function fireScratchFor(world: object, defs: readonly AbilityDef[]): FireScratch {
  const existing = scratchByWorld.get(world);
  if (existing !== undefined) return existing;
  const created = createFireScratch(defs);
  scratchByWorld.set(world, created);
  return created;
}

/** Publish a prebuilt scratch for `world` (run start, or a test). */
export function setFireScratch(world: object, scratch: FireScratch): void {
  scratchByWorld.set(world, scratch);
}

/**
 * Fire one ready instance (`R-5.3`/`R-5.5`): resolve the def's factory through
 * the registry, point the scratch context at this instance's def and emission,
 * invoke the behaviour, and return the cooldown anchor it reports.
 *
 * The caller (`AbilitySystem`) anchors the instance's cooldown to the returned
 * value, so `R-5.3`'s "since its last fire" has one source. A behaviour that
 * cannot produce its effect returns the anchor it believes applies; the
 * `projectile` behaviour returns `instance.cadenceTicks` after emitting, and
 * anchors nothing when its emission is empty.
 *
 * Setting `context.def` per call is what lets one context object serve every
 * instance without allocating (`AGENTS.md` §4).
 */
export function fireInstance(
  instance: { readonly defId: string; readonly cadenceTicks: number },
  def: AbilityDef,
  scratch: FireScratch,
): number {
  // `def` is the only context field that varies per instance; `defId` on the base
  // context is fixed at construction because the behaviour reads the *record*
  // (`ctx.def`), and `AbilityDef.id` is the def's own id — one source, no copy.
  scratch.context.def = def;
  // One behaviour per instance, built on its first fire and reused, so a cast
  // allocates nothing after that.
  let behavior = behaviorByInstance.get(instance);
  if (behavior === undefined) {
    const factory = behaviorFactoryFor(PRODUCTION_REGISTRY, def.deliveryKind);
    behavior = factory(scratch.context, instance as never);
    behaviorByInstance.set(instance, behavior);
  }
  return behavior.fire(instance as never);
}

/** The behaviour built for each ability instance; keyed weakly so it dies with the instance. */
const behaviorByInstance = new WeakMap<object, Behavior>();
