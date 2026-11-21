/**
 * `sim/abilities/behaviors/projectile` — the **`projectile`** ability behaviour
 * factory (`04` §4.1/§4.2/§4.5, `R-5.8`–`R-5.11`; L2).
 *
 * **What this closes.** `sim/abilities/behaviors/registry` shipped the dispatch
 * seam, the {@link Behavior}/{@link BehaviorFactory} contract and its totality
 * check, and registered **zero factories** — the table was built by injection so
 * the registry could be exercised without a combat stack. The measured
 * consequence: `AbilitySystem` ticked cooldowns and called `startCooldown()` on
 * every ready instance and **spawned nothing**, so the player could damage
 * nothing and `R-1.11(a)`'s victory path was unreachable. This file is the
 * `projectile` row of that table — the behaviour that emits projectiles.
 *
 * **One file per delivery kind (`04` §4.5).** This factory binds exactly one
 * `DeliveryKind` member, `"projectile"`. The other six kinds remain their own
 * future files; adding one never edits this file.
 *
 * **No branch on a content kind (`AGENTS.md` §3, `04` §4.4).** The motion family
 * (`straight`/`homing`/`ballistic`) is *not* compared here. The three members
 * differ only in the `R-5.8` motion inputs, which are read as data from the def
 * and handed to the store; `homingTarget` carries the behavioural difference
 * (a straight or ballistic projectile carries `null`). The def's `motion` maps to
 * the store's `behaviorKind` through the keyed table {@link MOTION_BEHAVIOR_KEY},
 * which is a lookup, not a branch — and `Record<ProjectileMotion, BehaviorKey>`
 * makes a new motion member a compile error until it has an entry.
 *
 * **Determinism (`AGENTS.md` §4, `R-16.6`).** The `R-5.10` fan draws jitter from
 * `STREAM_COMBAT` in ascending projectile-index order through
 * `sim/combat/projectiles`'s `emitSpread` — the one implementation of that rule —
 * so a count-`n` fan consumes exactly `n` draws in a fixed sequence. `sin`/`cos`
 * appear as emission *geometry*, which `R-16.6` permits; no selection, ordering or
 * tie-break decision derives from their low bits. No `Map`/`Set`/object-key
 * iteration; no wall clock; no `Math.random`.
 *
 * **Hot path (`AGENTS.md` §4).** `fire` is reached from the fixed-timestep
 * update. It reuses one caller-owned angle scratch array
 * ({@link ProjectileEmission.spreadAngles}) and one caller-owned
 * {@link ProjectileSpawn} template, mutating only primitive fields; the only
 * object it hands out is a pooled record the store already owns. Nothing here
 * allocates per projectile.
 *
 * **Division of labour with the firing path.** This module decides *what a fire
 * emits*; `sim/abilities/firing` decides *whether and in what order* instances
 * fire (`R-5.3`/`R-5.4`/`R-5.5`); `sim/combat/projectiles` owns motion, collision
 * and pierce (`R-5.8`/`R-5.11`). This factory therefore never re-derives the
 * readiness predicate — that would be a second copy of `R-5.3`.
 */

import type { AbilityDef } from "@/content/abilities";
import type { BehaviorKey } from "@/content/keys";
import type { EntityHandle } from "@/core/ecs";
import { sinCosOf, type SinCos } from "@/core/math";
import type { Rng } from "@/core/rng";
import {
  DEFAULT_PROJECTILE_LIFETIME_S,
  HARD_MAX_LIFETIME_TICKS,
  emitSpread,
  lifetimeSecondsToTicks,
} from "@/sim/combat/projectiles";
import type { MutableProjectileSpawn, ProjectileStore } from "@/sim/combat/projectile-store";
import type { AbilityDefId } from "@/core/ids";
import type { AreaFire } from "./area";
import type { AbilityInstance } from "../instance";
import { createAbilityStats, fillAbilityStats, type AbilityStats } from "../stats";
import type { Behavior, BehaviorContext, BehaviorFactory } from "./behavior";

/**
 * `R-5.8`'s `behaviorKind` for each authored motion, as a **keyed table**
 * (`04` §4.4: a lookup, never a branch on a content kind).
 *
 * The two unions are declared in different modules — `ProjectileMotion` in
 * `content/abilities/types`, `BehaviorKey` in `content/keys` — and hold the same
 * three names. Mapping one to the other explicitly keeps the correspondence
 * visible and makes a new member of either a compile error here, rather than an
 * implicit cast that silently passes a wrong key through.
 */
const MOTION_BEHAVIOR_KEY: Readonly<Record<AbilityDef["motion"], BehaviorKey>> = {
  straight: "straight",
  homing: "homing",
  ballistic: "ballistic",
  returning: "returning",
};

/**
 * `R-5.8` — whether a motion steers toward a target, as a **keyed table**
 * (`04` §4.4: a lookup, never a branch on a content kind).
 *
 * `steerToward` runs only when `homingTarget` is set, so this table is what
 * decides whether the firing path hands the projectile a target at all. A new
 * motion member is a compile error here until it declares its answer, which is
 * what keeps the correspondence total.
 */
const MOTION_HOMING: Readonly<Record<AbilityDef["motion"], boolean>> = {
  straight: false,
  homing: true,
  ballistic: false,
  returning: false,
};

/**
 * `R-21.7` — whether a motion flies until the hard lifetime cap instead of its authored
 * `lifetimeS`: a returning projectile lives until it is caught.
 */
const MOTION_RUNS_TO_HARD_CAP: Readonly<Record<AbilityDef["motion"], boolean>> = {
  straight: false,
  homing: false,
  ballistic: false,
  returning: true,
};

/**
 * The `homingTarget` a fire should carry for `motion`: the selected target for a
 * homing projectile, `null` for the straight and ballistic families (`R-5.8`).
 *
 * Exported so the firing path reads the motion rule from the module that owns it
 * rather than comparing a motion string itself (`AGENTS.md` §3).
 */
export function homingTargetForMotion<T>(motion: AbilityDef["motion"], target: T | null): T | null {
  return MOTION_HOMING[motion] ? target : null;
}

/**
 * `R-5.9` — the authored lifetime in ticks, with the rule's default applied and
 * the rule's hard cap enforced.
 *
 * `lifetimeS` defaults to `DEFAULT_PROJECTILE_LIFETIME_S` when omitted, and a
 * projectile past `DEFAULT_PROJECTILE_MAX_LIFETIME_S` is hard-despawned
 * regardless — so an authored lifetime beyond the hard cap is clamped to it here
 * rather than spawning a record `stepProjectile` would cull on its first tick.
 */
export function projectileLifetimeTicks(def: AbilityDef): number {
  if (MOTION_RUNS_TO_HARD_CAP[def.motion]) return HARD_MAX_LIFETIME_TICKS;
  const authored = def.lifetimeS ?? DEFAULT_PROJECTILE_LIFETIME_S;
  const ticks = lifetimeSecondsToTicks(authored);
  return ticks > HARD_MAX_LIFETIME_TICKS ? HARD_MAX_LIFETIME_TICKS : ticks;
}

/**
 * The per-fire inputs an emission needs that are **not** on the def: where the
 * ability originates and which way it aims. Supplied per tick by the firing path,
 * which resolves them from the tick's target and the caster's transform.
 *
 * Every other number — speed, count, spread, pierce, lifetime, element, damage —
 * is read from the immutable {@link AbilityDef}, so the def stays that number's
 * single definition site (`AGENTS.md` §1) and this factory restates none of them.
 */
export interface ProjectileEmission {
  /**
   * The projectile store to emit into — the world's own (`R-11.14`). `null`
   * before the scratch is bound to a world; a fire with `null` emits nothing.
   */
  store: ProjectileStore | null;
  /** The caster's handle; the projectile's `ownerHandle` (`R-5.11` provenance). */
  ownerHandle: EntityHandle;
  /** Emission origin, metres. Read and copied, never retained. */
  originX: number;
  originY: number;
  originZ: number;
  /** `R-5.10` — aim in the XZ plane, radians, before the fan is applied. */
  aimRad: number;
  /** `R-5.10`'s jitter stream: `STREAM_COMBAT` (`04` §4.3 rule 4). */
  stream: Rng | null;
  /** `R-5.8` — the homing target, or `null` for straight/ballistic. */
  homingTarget: EntityHandle | null;
  /**
   * Caller-owned scratch for the `R-5.10` fan angles, reused on every fire so the
   * hot path allocates nothing beyond the first call. `emitSpread` writes up to
   * `projectileCount` entries, so the caller sizes it to the largest count it can
   * emit.
   */
  spreadAngles: number[];
  /**
   * Caller-owned {@link MutableProjectileSpawn} template. `fire` fills it in place
   * and passes it to the store, which copies the fields it needs into a pooled
   * record and retains no reference — so one template serves every projectile of
   * every fire, and no spec object is allocated per emission. Build it once with
   * `createSpawnTemplate` (`sim/combat`).
   */
  spawnTemplate: MutableProjectileSpawn;
}

/**
 * The concrete {@link BehaviorContext} the firing path builds for this factory
 * (`04` §4.2). The base context carries the `defId`; a projectile behaviour also
 * needs the immutable def, for the authored numbers it emits with.
 */
export interface ProjectileBehaviorContext extends BehaviorContext {
  /**
   * The immutable content record this instance was built from (`04` §4.2). The
   * field is reassignable so one per-world context object can serve every
   * instance without allocating; the {@link AbilityDef} it points at is never
   * mutated (`04` §5.1: the def is L1 content).
   */
  def: AbilityDef;
  /**
   * The per-tick emission inputs. `null` means "there is nothing to emit this
   * tick" — an honest idle, distinct from a fabricated empty fire.
   */
  emission: ProjectileEmission | null;
  /**
   * The instance's level-scaled numbers (`04` §6.1), filled by the firing path
   * before each fire. `null` means level 1 of the def.
   */
  stats?: AbilityStats | null;
  /** The per-fire inputs the area delivery kinds read (`04` §4.1). */
  area?: AreaFire | null;
}

/** Level-1 stats for a context that carries none; filled in place per fire. */
const LEVEL_ONE_STATS: AbilityStats = createAbilityStats();

/**
 * The `"projectile"` {@link BehaviorFactory} (`04` §4.2). Returns a behaviour
 * whose `fire` emits the def's `R-5.10` fan and returns `R-5.3`'s cooldown anchor.
 *
 * The factory captures nothing mutable across instances: everything a fire needs
 * arrives in the context, so one factory serves every instance.
 */
export const projectileBehaviorFactory: BehaviorFactory = (ctx: BehaviorContext): Behavior => {
  const pctx = ctx as ProjectileBehaviorContext;
  const def = pctx.def;
  const behaviorKey = MOTION_BEHAVIOR_KEY[def.motion];
  const lifetimeTicks = projectileLifetimeTicks(def);

  return {
    /**
     * `R-5.3` — readiness belongs to the firing path, which owns the anchor and
     * the target predicate (`sim/abilities/firing`). A behaviour that re-derived
     * it would be the second copy of the rule the module brief warns against, so
     * this reports only the instance's own trigger state, which the caller has
     * already established by selecting this instance to fire.
     */
    isReady(instance: AbilityInstance): boolean {
      return instance.firesAutomatically && instance.cooldownRemainingTicks === 0;
    },

    /**
     * `R-5.8`/`R-5.10`/`R-5.11` — emit the fan and return the cooldown anchor.
     *
     * The returned value is the instance's `cadenceTicks`, which is what
     * `R-5.3`'s "since its last fire" anchor is set from; returning it here keeps
     * the anchor's source in one place. A `null` emission emits nothing and
     * anchors nothing, which is the honest idle.
     */
    fire(instance: AbilityInstance): number {
      const emission = pctx.emission;
      if (emission === null) return 0;
      const stats = pctx.stats ?? fillAbilityStats(def, 1, LEVEL_ONE_STATS);
      emitFan(def, stats, emission, behaviorKey, lifetimeTicks);
      return instance.cadenceTicks;
    },

    /**
     * No per-instance state to advance. `R-5.8`'s motion is the
     * `ProjectileSystem`'s per-tick walk over the store, not a per-instance step;
     * adding a second place that moves projectiles would be a rival owner of the
     * motion rule.
     */
    tick(): void {
      // Intentionally empty; see the docstring above.
    },
  };
};

/** Scratch for `sinCosOf`, written and read inside one call (`R-16.6`'s platform-safe set). */
const trig: SinCos = { sin: 0, cos: 0 };

/**
 * Emit one `R-5.10` fan of projectiles, in ascending projectile-index order.
 *
 * The angles come from `emitSpread` — the single implementation of `R-5.10`'s fan
 * geometry and of its `STREAM_COMBAT` draw — so the rule's arithmetic exists once
 * and this function only supplies inputs and turns each angle into a velocity.
 *
 * Each angle becomes a direction through `sinCosOf`, the same bits on every platform
 * (`R-16.6`'s platform-safe set, D-581).
 */
function emitFan(
  def: AbilityDef,
  stats: AbilityStats,
  emission: ProjectileEmission,
  behaviorKey: BehaviorKey,
  lifetimeTicks: number,
): void {
  // `R-5.10`: the emission count is the level-scaled `projectileCount`; a
  // declared count below 1 still emits exactly one projectile, never a fan of zero.
  const count = stats.projectileCount > 1 ? stats.projectileCount : 1;
  const store = emission.store;
  const stream = emission.stream;
  // A scratch record that has not been bound to a world yet (no store, no RNG
  // stream) emits nothing. `createFireScratch` always binds both before any fire,
  // so this is the honest guard on a reused record rather than a reachable
  // production state.
  if (store === null || stream === null) return;

  const angles = emission.spreadAngles;
  const written = emitSpread(emission.aimRad, count, stream, angles);
  const speed = def.projectileSpeed;
  const template = emission.spawnTemplate;

  for (let i = 0; i < written; i += 1) {
    const angle = angles[i]!;
    // The template is filled in place and consumed immediately by the store,
    // which copies the fields into a pooled record and keeps no reference
    // (`AGENTS.md` §4: no allocation on the fixed-timestep path).
    template.ownerHandle = emission.ownerHandle;
    // `R-2.8`/`R-6.11`: a player ability damages enemies, never the player or
    // their summons. The faction is what the layer test reads.
    template.ownerFaction = "player";
    template.behaviorKind = behaviorKey;
    template.position.x = emission.originX;
    template.position.y = emission.originY;
    template.position.z = emission.originZ;
    sinCosOf(angle, trig);
    template.velocity.x = trig.cos * speed;
    template.velocity.y = 0;
    template.velocity.z = trig.sin * speed;
    template.lifetimeTicks = lifetimeTicks;
    // `R-5.11`: pierce starts at the ability's authored `piercing`.
    template.pierceRemaining = stats.piercing;
    template.homingTarget = emission.homingTarget;
    template.ballistic = def.ballistic;
    template.damage.baseDamage = stats.baseDamage;
    template.damage.element = def.element;
    template.damage.critEligible = def.critEligible;
    template.damage.bypassShield = false;
    // `R-21.6`/`R-21.7`: the bounce budget and the distance a returning projectile flies out.
    template.bounceRemaining = stats.bounceCount;
    template.returnRangeM = stats.range;
    // `R-11.14`/`R-18.4`: at the live cap the store drops the spawn and counts it.
    // That is the store's policy and this factory does not override it by
    // recycling the oldest projectile.
    const spawned = store.spawn(template);
    // `R-5.14`: the record carries its ability so the hit resolves statuses and
    // emits `DamageDealt` for it.
    if (spawned !== null) spawned.abilityId = def.id as AbilityDefId;
  }
}
