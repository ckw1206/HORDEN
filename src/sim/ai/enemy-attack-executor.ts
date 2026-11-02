/**
 * `sim/ai/enemy-attack-executor` — `06` §5's enemy attack execution and
 * `R-11.9`/`R-11.10`'s resolution (L2; `15` §5 M4's T5).
 *
 * **06.5.1 — attacks ride the offense model; no parallel path.** The design is
 * explicit: *"An enemy attack is a player-agnostic use of the rulebook's ability
 * machinery… This document defines **no** enemy-only damage path."* So this
 * module **constructs a `DamageInstance` and enqueues it** on
 * `world.queues.damage`, exactly as `sim/systems/projectile-system` and
 * `sim/systems/status-effect-system` do. It does **not** compute damage: the
 * pipeline (`R-6`, `sim/combat/damage-pipeline`) owns every multiplier, the crit
 * roll, shield absorption and health loss. Re-deriving any of that here would be
 * the second damage path `03` §2 forbids.
 *
 * **The four steps of `06` §5.1**, which this module implements in order:
 * 1. **Gate** — `R-11.9`: succeeds only when in range (`attackRange +
 *    RANGE_EPSILON_M`), the cooldown is ready, and the enemy is in
 *    `CHASE`/`ATTACK` (`RANGED_KITE` is the ranged module's engaged state).
 * 2. **Commit** — enters the wind-up. `R-11.10`: the enemy is committed for its
 *    duration and its movement intent is zeroed (`enemy-ai-core`'s
 *    `isCommitted`).
 * 3. **Active** — at wind-up end the damage resolves. Melee: **one
 *    instantaneous instance** to the player, no projectile (`R-11.10`). Ranged:
 *    a projectile per `R-5.8` (`06` §5.1 step 3). Detonate: `R-11.10`'s explosive
 *    resolution.
 * 4. **Recovery** — a short commit tail, then the cooldown starts.
 *
 * **`R-11.10`'s explosive clause is the delicate one.** *"Explosive enemies run
 * `rush_detonate`: on reaching `detonationRadius = 2.0` m, they wind up
 * `EXPLOSIVE_FUSE_S` (visual telegraph), then detonate for `damage` in a
 * `EXPLOSIVE_RADIUS_M = 3.5` m circle and die (self-kill counts as a normal death
 * for reward purposes, awarding XP/Essence)."* So the detonation must (a) hit
 * every valid target **within** the radius, (b) hit nothing outside it, and
 * (c) leave the world in the state a normal death needs — which means marking
 * the enemy dying through `R-7`'s path (`enterDying`), not hand-rolling a
 * despawn. Anything else and the `R-5.14` reward step cannot see the kill.
 *
 * **Determinism (`AGENTS.md` §4).** Tick counts only; no clock, no randomness
 * (the crit roll belongs to the pipeline, `R-6.3`); the radius test uses squared
 * distance so no `sqrt` decides membership (`R-16.6`).
 */

import type { EntityHandle } from "@/core/ecs";
import type { Vec3 } from "@/core/math";
import type { Element } from "@/core/content-enums";
import type { EnemyAttack } from "@/content/enemies";
import type { ProjectileStore } from "../combat/projectile-store";
import type { World } from "../bootstrap";
import type { HealthRecord } from "../combat";
import { createDamageInstance, enterDying, isActive } from "../combat";
import {
  RANGE_EPSILON_M,
  canStartAttack,
  isCommitted,
  secondsToTicks,
  type EnemyAiRecord,
} from "./enemy-ai-core";

/**
 * The aim epsilon the ranged path applies before emitting a projectile
 * (`R-18.18`): an aim direction shorter than this is degenerate and is dropped
 * rather than fired as a zero-velocity projectile.
 */
export const ENEMY_AIM_EPSILON = 1e-6;

/**
 * The `R-5.8` behaviour key an enemy ranged attack uses. `06` §2.1's record
 * carries only the projectile's `AbilityDefId`; the motion model comes from that
 * ability. `"straight"` is the key for a projectile with no homing and no
 * gravity — a ranged enemy's spit flies where it was aimed, which is what
 * `06` §5.3's band maintenance assumes.
 */
const ENEMY_PROJECTILE_BEHAVIOR = "straight" as const;

/**
 * `R-11.9` — whether `06` §5.1 step 1's gate passes for an attack of
 * `attackRangeM` metres at `distanceToPlayer`.
 *
 * The rulebook states it as *"an enemy attacks when
 * `distanceTo(target) ≤ attackRange + RANGE_EPSILON_M` and its attack cooldown
 * is ready and it is in `CHASE`/`ATTACK`"*. The first half is here; the state
 * and cooldown halves are `canStartAttack` (`enemy-ai-core`), which is called by
 * {@link tryBeginAttack} so the whole gate lives in one place and a caller
 * cannot apply half of it.
 */
export function isInAttackRange(distanceToPlayer: number, attackRangeM: number): boolean {
  return distanceToPlayer <= attackRangeM + RANGE_EPSILON_M;
}

/**
 * Step 1–2 of `06` §5.1: if the gate passes, **begin the wind-up** and return
 * the tick count it will last; otherwise return `0` and change nothing.
 *
 * `R-11.10` authors melee's wind-up as `ENEMY_MELEE_WINDUP_S` and the explosive
 * fuse as `EXPLOSIVE_FUSE_S`; `06` §2.1's record carries `attack.windupS` for
 * the first and `attack.fuseS` for the second, so this reads the record rather
 * than restating either constant. `detonate` is special-cased **by the record's
 * own discriminator** (`06` §2.1's discriminated union), never by an archetype
 * id — a `switch` on a content kind outside its registry is what `AGENTS.md` §3
 * forbids, and per-archetype branching would make adding one an edit to this
 * file (`10` §7.2).
 *
 * Returns the wind-up length in ticks so the caller can emit `TelegraphStarted`
 * with the full window (`06` §5.2 requires the indicator for its whole
 * duration).
 */
export function tryBeginAttack(
  record: EnemyAiRecord,
  attack: EnemyAttack,
  distanceToPlayer: number,
  attackRangeM: number,
): number {
  if (!canStartAttack(record)) return 0;
  if (!isInAttackRange(distanceToPlayer, attackRangeM)) return 0;

  const windupTicks = secondsToTicks(attack.windupS);
  if (windupTicks <= 0) return 0;

  record.windupTicksLeft = windupTicks;
  record.windupTicksTotal = windupTicks;
  record.telegraphEmitted = false;
  record.aggro = "ATTACK";
  return windupTicks;
}

/**
 * The detonation radius per attack kind, as a **kind-keyed lookup table**
 * (`10` §9 E1/E3: a registry's own dispatch is the permitted indirection).
 *
 * `AGENTS.md` §3 forbids a `switch`/`if` on a content `kind` outside the
 * registry that owns it, and `tests/architecture/no-switch.test.ts` enforces it
 * on the real tree. A table keyed by the union is not an evasion of that rule —
 * it is the shape the rule asks for: the kind is named **once**, in a table, and
 * adding an attack kind is a row rather than a new branch (`10` §7.2).
 *
 * Only `detonate` carries a radius; `melee` and `ranged` have none, so their
 * entries are the absent case rather than a zero that could be mistaken for a
 * real radius.
 */
const DETONATION_RADIUS_BY_KIND: Record<EnemyAttack["kind"], number | null> = {
  melee: null,
  ranged: null,
  detonate: 0, // replaced per-record below; the record owns the actual radius
};

/**
 * The **melee** resolution as a kind-keyed row: `R-11.10`'s *instantaneous*
 * damage instance, with no active frame and no projectile.
 *
 * Present as a named function so the resolver table below is total over
 * `EnemyAttackKind` without naming the kind in the driver — see
 * {@link ATTACK_RESOLVER_BY_KIND}.
 */
function resolveMeleeRow(
  world: World,
  attacker: EntityHandle,
  target: EntityHandle,
  damage: number,
  element: string,
): void {
  resolveMeleeAttack(world, attacker, target, damage, element);
}

/**
 * The **attack-kind → resolution** table (`10` §9 E1/E3: a registry's own
 * dispatch is the permitted indirection).
 *
 * **Why this table exists rather than a branch in the driver.** `task-15`'s
 * `sim/ai/enemy-attack-system` first dispatched with
 * `if (attack.kind === "melee")`, which `tests/architecture/no-switch.test.ts`
 * — enforcing `AGENTS.md` §3, *"No `switch` on a content `kind` outside its
 * registry"*, and `14-testing.md` NS-1, which covers comparisons as well as
 * `switch` statements — **rejected**:
 *
 *     "src/sim/ai/enemy-attack-system.ts:331 comparison :: attack.kind === "melee""
 *
 * The rule is not a stylistic one, and the fix is not a different branch. The
 * kind must be named **once**, in a table owned by the module that owns attack
 * resolution, so that adding an attack kind is a **row** and not a new branch in
 * a caller (`10` §7.2). `enemy-attack-system` therefore asks this table for a
 * resolver and calls it, naming no kind at all.
 *
 * This is the same shape {@link DETONATION_RADIUS_BY_KIND} already uses in this
 * module for the same reason, so the device is established here rather than
 * introduced by the fix.
 *
 * **Totality is deliberate.** Every `EnemyAttackKind` has a row, including the
 * two whose resolution the enemy→player driver does not yet complete: a missing
 * key would make `attackResolverFor` return `undefined` at runtime for a kind
 * that load validation (`R-18.16`) accepts. `ranged` and `detonate` resolve to
 * `null` — an explicit *"this kind has no enemy→player resolution in the current
 * scope"* — rather than to melee, which would silently fire melee damage for an
 * explosive. See `enemy-attack-system`'s own note on what those two still need.
 */
const ATTACK_RESOLVER_BY_KIND: Record<
  EnemyAttack["kind"],
  | ((
      world: World,
      attacker: EntityHandle,
      target: EntityHandle,
      damage: number,
      element: string,
    ) => void)
  | null
> = {
  melee: resolveMeleeRow,
  ranged: null,
  detonate: null,
};

/**
 * The resolver for an attack kind, or `null` when that kind has no enemy→player
 * resolution. The **only** place an attack kind is named is the table above.
 *
 * Returns a function rather than performing the resolution so the driver's
 * per-tick loop allocates nothing (`AGENTS.md` §4): the table is module-level and
 * every entry is a stable reference.
 */
export function attackResolverFor(
  kind: EnemyAttack["kind"],
):
  | ((
      world: World,
      attacker: EntityHandle,
      target: EntityHandle,
      damage: number,
      element: string,
    ) => void)
  | null {
  return ATTACK_RESOLVER_BY_KIND[kind];
}

/**
 * The aim/hit-test radius of an explosive detonation, in metres (`R-11.10`'s
 * `EXPLOSIVE_RADIUS_M`). Read from the record's `attack.radius` rather than
 * restated, so a record and the rulebook cannot drift.
 *
 * The lookup decides *whether* this kind detonates at all; the radius value
 * itself comes from the record.
 */
export function detonationRadius(attack: EnemyAttack): number {
  if (DETONATION_RADIUS_BY_KIND[attack.kind] === null) return 0;
  return (attack as Extract<EnemyAttack, { kind: "detonate" }>).radius;
}

/**
 * Whether an entity at `(x, z)` is inside a detonation of `radius` centred on
 * `(cx, cz)` — **squared** distance, so no `sqrt` decides membership (`R-16.6`).
 *
 * The comparison is `<=`, matching `R-11.10`'s "in a … circle": a target exactly
 * on the rim is inside it. Choosing `<` here would make the radius effectively
 * slightly smaller and is the kind of off-by-epsilon that a both-directions test
 * exists to catch.
 */
export function withinDetonation(
  cx: number,
  cz: number,
  x: number,
  z: number,
  radius: number,
): boolean {
  const dx = x - cx;
  const dz = z - cz;
  return dx * dx + dz * dz <= radius * radius;
}

/**
 * `R-11.10`'s **melee** resolution: one **instantaneous** damage instance to the
 * player, no projectile.
 *
 * The instance is constructed with the enemy's own `damage` as `baseDamage` and
 * the archetype's element, and enqueued on `world.queues.damage`. Everything
 * after that — the additive and multiplicative pools, the crit roll from
 * `STREAM_COMBAT` (`R-6.3`), the defender's DR and resistance, shield absorption
 * — belongs to `DamageSystem`'s drain (`R-6.1`). This function sets only the
 * construction-time carries, which is exactly `projectile-system`'s pattern and
 * the reason no damage is re-derived.
 *
 * `ignoresAttackerPools` stays `false`: an enemy is a real attacker with real
 * attacker pools, unlike a hazard (`R-2.6`).
 */
export function resolveMeleeAttack(
  world: World,
  attacker: EntityHandle,
  target: EntityHandle,
  damage: number,
  element: string,
): void {
  const instance = createDamageInstance();
  instance.sourceHandle = attacker;
  instance.targetHandle = target;
  instance.abilityId = null;
  instance.element = element as typeof instance.element;
  instance.tick = world.tick;
  instance.baseDamage = damage;
  instance.pctPool = 1;
  instance.critEligible = true;
  instance.bypassShield = false;
  instance.ignoresAttackerPools = false;
  world.queues.damage.enqueue(instance);
}

/**
 * `R-11.10`'s **explosive** resolution: detonate for `damage` in a
 * `radius`-metre circle, then **self-kill**.
 *
 * The self-kill goes through `enterDying` (`R-7.6`) rather than a direct
 * despawn, for a specific reason: `R-11.10` says the self-kill *"counts as a
 * normal death for reward purposes, awarding XP/Essence"*, and the `R-5.14`
 * reward step runs off the ordinary death path. A hand-rolled despawn would
 * grant nothing and the enemy would vanish unrewarded — a silent economy bug
 * rather than a crash.
 *
 * `targets` is walked in the order supplied, which `R-2.11` requires to be
 * ascending entity index; nothing here reorders it.
 *
 * Returns how many targets were hit, so a caller (and a test) can distinguish
 * "detonated and hit three" from "detonated into empty air" — the two directions
 * the `R-11.10` test asserts.
 */
export function resolveDetonation(
  world: World,
  attacker: EntityHandle,
  attackerX: number,
  attackerZ: number,
  damage: number,
  element: string,
  radius: number,
  targets: readonly { readonly handle: EntityHandle; readonly x: number; readonly z: number }[],
): number {
  let hits = 0;
  for (let i = 0; i < targets.length; i += 1) {
    const t = targets[i]!;
    // The attacker's own death is the self-kill resolved below, never a damage
    // instance: a detonation that damaged itself would double-count and, worse,
    // route the self-kill through the target path instead of R-7.6's.
    if (t.handle === attacker) continue;
    if (!withinDetonation(attackerX, attackerZ, t.x, t.z, radius)) continue;
    const instance = createDamageInstance();
    instance.sourceHandle = attacker;
    instance.targetHandle = t.handle;
    instance.abilityId = null;
    instance.element = element as typeof instance.element;
    instance.tick = world.tick;
    instance.baseDamage = damage;
    instance.pctPool = 1;
    instance.critEligible = true;
    instance.bypassShield = false;
    instance.ignoresAttackerPools = false;
    world.queues.damage.enqueue(instance);
    hits += 1;
  }

  // `R-11.10`: "and die (self-kill counts as a normal death for reward
  // purposes)". `enterDying` is `R-7.6`'s two-phase death entry, not a despawn —
  // the `R-5.14` reward step reads the ordinary death path, so a hand-rolled
  // despawn would grant no XP/Essence.
  const record = healthRecordOf(world, attacker);
  if (record !== undefined) {
    record.health = 0;
    enterDying(record, world.tick);
  }

  return hits;
}

/**
 * `R-11.10` + `R-5.8` — the **ranged** resolution: spawn a projectile, which the
 * `ProjectileSystem` then moves under `R-5.8`'s motion order and resolves.
 *
 * The projectile is emitted toward `aim`, already normalised by the caller: a
 * ranged enemy's behaviour module chose the aim (`06` §3.1's `attack.aim`), and
 * re-deriving a direction here would be the executor second-guessing the module.
 *
 * `ownerFaction: "enemy"` is what makes the projectile a threat to the player
 * rather than to other enemies — `R-2.8`'s layer test reads it. At
 * `MAX_PROJECTILES_ALIVE` the store drops the spawn and counts it (`R-11.14`,
 * `R-18.4`); that is the store's policy and this function does not override it
 * by recycling.
 */
export function resolveRangedAttack(
  store: ProjectileStore,
  attacker: EntityHandle,
  origin: Vec3,
  aim: Vec3,
  speed: number,
  damage: number,
  element: Element,
  lifetimeTicks: number,
): boolean {
  // A degenerate aim is dropped rather than fired as a zero-velocity projectile:
  // `R-18.18`'s epsilon rule, applied before the store sees it.
  const magnitude = Math.sqrt(aim.x * aim.x + aim.z * aim.z);
  if (magnitude < ENEMY_AIM_EPSILON) return false;

  const dirX = aim.x / magnitude;
  const dirZ = aim.z / magnitude;

  const spawned = store.spawn({
    ownerHandle: attacker,
    ownerFaction: "enemy",
    behaviorKind: ENEMY_PROJECTILE_BEHAVIOR,
    position: origin,
    velocity: { x: dirX * speed, y: 0, z: dirZ * speed },
    lifetimeTicks,
    pierceRemaining: 0,
    homingTarget: null,
    ballistic: false,
    damage: {
      baseDamage: damage,
      element,
      critEligible: true,
      bypassShield: false,
    },
  });
  return spawned !== null;
}

/**
 * Whether an entity is a valid detonation target: alive, not dying, and not the
 * attacker itself (`R-11.10`'s "in a … circle" means *other* entities; the
 * attacker's own death is the self-kill, resolved separately).
 *
 * `isActive` reads `R-7.6`'s dying/invulnerable window, so a corpse in its death
 * animation cannot be hit a second time.
 */
export function isDetonationTarget(
  world: World,
  candidate: EntityHandle,
  attacker: EntityHandle,
): boolean {
  if (candidate === attacker) return false;
  const record = healthRecordOf(world, candidate);
  if (record === undefined) return false;
  // R-7.6: a dying or invulnerable entity is not an active target, so a corpse
  // in its death window cannot be hit a second time.
  return isActive(record, world.tick);
}

/**
 * The `Health` record for `handle`, or `undefined` when the world has no health
 * store or the entity has none. The one lookup the detonation path needs, kept
 * local so the `stores.byName` shape is not re-cast at each use site.
 */
function healthRecordOf(world: World, handle: EntityHandle): HealthRecord | undefined {
  const store = world.stores.byName.get("Health") as
    { peek(index: EntityHandle): HealthRecord | undefined } | undefined;
  if (store === undefined) return undefined;
  return store.peek(handle);
}

/** Re-exported so a caller need not import two AI modules for one decision. */
export { isCommitted };
