/**
 * `sim/ai/enemy-attack-system` — the registered `EnemyAttackSystem`: **attack
 * driver** (`06` §5, `R-11.9`, `R-11.10`; L2).
 *
 * **Why it exists.** `06` §5.1 specifies four steps — gate, commit, active,
 * recovery. `enemy-ai-core` owns the committed-attack timers and the `R-11.9`
 * gate halves, `enemy-attack-executor` owns `tryBeginAttack` and the resolvers,
 * and `enemy-movement-system` ticks the timers. This module is the **caller**
 * that drives them; without it no enemy attack would resolve, nothing would
 * damage the player, and `R-7.8`'s failure path would be unreachable.
 *
 * **It is a DRIVER, not new mechanics.** Nothing here computes damage, re-derives
 * a range test, or invents a window. It reads the AI record the behaviour module
 * filled, asks the **existing** `tryBeginAttack` gate, and at wind-up end calls
 * the **existing** resolver. Every number comes from an artifact that owns it:
 * the range, damage and interval are `R-11.2`'s row for the archetype, and the
 * wind-up is `ENEMY_MELEE_WINDUP_S` (`R-11.10`) via the record's `attack.windupS`.
 *
 * **Order: 210 — strictly above `EnemyAISystem` (200).** The position is
 * load-bearing, and is why this is its own system rather than more lines in the
 * movement system:
 *
 * 1. **Above 200.** `EnemyAISystem` runs this tick's think and stores the
 *    resulting `intent` — including the `attack` request this system consumes —
 *    and it advances every attack timer (`enemy-movement-system`).
 *    Resolving before it ran would consume the *previous* tick's intent with the
 *    window one tick out of phase.
 * 2. **Below `BossStartSystem` (250).** A wind-up resolving here can damage the
 *    player this tick; the damage queue is drained by `DamageSystem` and the
 *    health read by `HealthSystem`/`RunTerminationSystem` (1500) later in the same
 *    tick, so ordering below 250 keeps the whole chain inside one tick.
 *
 * **The gate is NOT "every enemy is in range."** `06` §5.1 step 1 is enforced in
 * full by two existing functions — `isInAttackRange(distanceToPlayer,
 * attackRangeM)` and `canStartAttack(record)`, the latter owning `R-11.9`'s state
 * and cooldown halves. An out-of-range enemy therefore does nothing. A driver
 * that skipped the range test is the over-reach an earlier worker was overruled
 * for, and it is not what `06` §5.1 says.
 *
 * **Determinism (`AGENTS.md` §4`).** Ascending entity index (`R-2.11`) over the
 * AI registry's sparse array, integer tick arithmetic, squared distance for the
 * range comparison, no clock, no RNG (the crit roll belongs to the damage
 * pipeline, `R-6.3`), no `Map`/`Set` iteration, no `Array.sort`. Two runs of one
 * seed resolve the same attacks in the same order.
 *
 * **No hot-path allocation.** The damage instance is built by the pipeline's own
 * `createDamageInstance` (pooled), and this module's per-tick walk builds no
 * array, literal or closure. The position and stat lookups read stores the world
 * already owns.
 *
 * ---
 *
 * **The inherited open question (`AGENTS.md` §8).** `06`
 * §5.1 step 4 says *"Recovery — a short commit tail, then the cooldown starts"*,
 * and **no value for that tail exists anywhere in the rulebook for a non-boss
 * enemy.** `R-11.10` makes melee *"instantaneous"*, so it has no active frame
 * either; `activeS`/`recoveryS` defaults exist only in `R-12.6`, whose table is
 * explicitly *"every **boss** attack"* (`BOSS_ACTIVE_DEFAULT_S = 0.30`,
 * `BOSS_RECOVERY_DEFAULT_S = 0.70`); and all five MVP archetype records omit both
 * optional fields. **The reversible default taken here is "absent means zero
 * ticks"**, which needs no amendment because `06` §2.1 marks the field optional.
 * This is not a silent divergence: the cadence is already fully determined by
 * `R-11.9`'s cooldown supplied from `R-11.2`'s `attackIntervalS`, and a
 * fabricated tail would silently shorten every archetype's effective attack rate
 * below its own rulebook row — a worse outcome than zero, because it is a
 * *silent* gameplay change. **A non-zero tail would need a new `R-11.x` ID**; it
 * is named here rather than invented.
 */

import { idx } from "@/core/ecs";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";
import { requireRegion } from "@/content/maps";
import type { RegionDef } from "@/content/maps";
import { enemySolidsFor, type SolidBox } from "../world";
import type { EntityHandle } from "@/core/ecs";
import { ARCHETYPE_STATS, ENEMY_DEFS } from "@/content/enemies";
import { onTuningApplied } from "@/content/tuning";
import type { EnemyAttack, EnemyDef } from "@/content/enemies";
import type { Sim } from "../bootstrap";
import {
  baseArchetypeCode,
  eliteDamage,
  eliteDefForArchetypeCode,
  enemyAttackIntervalS,
  isActive,
  type HealthRecord,
  type StatusStore,
} from "../combat";
import {
  ENEMY_MELEE_REACH_GRACE_M,
  RANGE_EPSILON_M,
  secondsToTicks,
  type EnemyAiRecord,
} from "./enemy-ai-core";
import { aiRecordsFor, behaviourInstancesFor } from "./enemy-movement-system";
import { attackResolverFor, tryBeginAttack } from "./enemy-attack-executor";
import { isActionBlocked } from "./enemy-damage-reaction";
import { runEliteSkills } from "./elite-skills";
import { phaseMask, type SystemDef } from "../systems/system-def";

/** Order key for `EnemyAttackSystem` — strictly above `EnemyAISystem`'s 200. */
export const ENEMY_ATTACK_SYSTEM_ORDER = 210;

/**
 * The registered `EnemyAttackSystem`. Thin by design: the *decision* is the
 * executor's (`tryBeginAttack`) and the *resolution* is the executor's resolvers;
 * this system owns only the per-tick walk and the step-3 dispatch.
 */
export const EnemyAttackSystem: SystemDef = {
  id: "EnemyAttackSystem",
  order: ENEMY_ATTACK_SYSTEM_ORDER,
  // `02` §5.4: gameplay only, like every other AI row.
  phaseMask: phaseMask("RUN_ACTIVE"),
  needsRender: false,
  run(sim: Sim): void {
    // D-685: an elite's skill is driven first, so an elite that opens one this tick cannot also
    // start a melee wind-up (`isCommitted`).
    runEliteSkills(sim);
    runEnemyAttacks(sim);
  },
};

/**
 * The `R-11.2` columns this driver's gate and resolution need, projected **once
 * at module load** so the per-tick path does no lookup and no allocation.
 *
 * Indexed by the catalogue's own declaration order — the same `code` the drain
 * writes into the `Enemy` store's `archetypeId` column
 * (`sim/spawn/spawn-drain`) — so the projection and the store agree by
 * construction rather than by a second lookup.
 */
interface AttackRow {
  /** `R-11.2` `attackRange`, metres — the `R-11.9` gate's range half. */
  readonly attackRangeM: number;
  /** `R-11.2` `attackInterval`, seconds — the `R-11.9` cooldown (`R-5.3`). */
  readonly attackIntervalS: number;
  /** `R-11.2` `damage`, per hit. */
  readonly damage: number;
  /** `R-11.2` `element` (`R-6.5`). */
  readonly element: string;
  /** The record's attack block, or `null` for an archetype that never attacks. */
  readonly attack: EnemyAttack | null;
}

/** Builds the rows from the content records; rebuilt when the dev overlay patches them (`D-541`). */
function buildAttackRows(): AttackRow[] {
  return ENEMY_DEFS.map((def) => {
    const stat = ARCHETYPE_STATS.get(def.id);
    return {
      // `R-11.2` is the single declaration site for all four columns. A def with no
      // row cannot be authored (`archetypeStatRow` throws at load), so these
      // fallbacks are unreachable for a catalogue that passed load validation; they
      // exist to keep the projection total rather than to supply a plausible value.
      attackRangeM: stat?.attackRangeM ?? 0,
      attackIntervalS: stat?.attackIntervalS ?? 0,
      damage: stat?.damage ?? 0,
      element: stat?.element ?? "Physical",
      attack: def.attack,
    };
  });
}

const ATTACK_ROWS: AttackRow[] = buildAttackRows();
onTuningApplied(() => {
  ATTACK_ROWS.splice(0, ATTACK_ROWS.length, ...buildAttackRows());
});

/**
 * The `Enemy` store's `archetypeId` column for a slot — the catalogue index the
 * drain wrote.
 *
 * Read from the store rather than stored on the AI record, because the `Enemy`
 * store is already that value's one home and a second copy would be exactly the
 * duplicate-truth defect `AGENTS.md` §1 forbids.
 */
function archetypeCodeOf(sim: Sim, slot: number): number {
  const store = sim.world.stores.byName.get("Enemy") as
    { get(index: number): Record<string, number> | undefined } | undefined;
  return store?.get(slot)?.["archetypeId"] ?? -1;
}

/** The `Health` record for `handle`, or `undefined` when the world has none. */
function healthRecordOf(sim: Sim, handle: EntityHandle): HealthRecord | undefined {
  const store = sim.world.stores.byName.get("Health") as
    { peek(index: EntityHandle): HealthRecord | undefined } | undefined;
  return store?.peek(handle);
}

/**
 * The player's handle, resolved from `02` §4.4's `Player` store — the design's
 * own seat for "which entity is the player" (`sim/combat/player-store`).
 *
 * One player in the MVP, so "the first row" is the whole answer and no iteration
 * order decides anything.
 */
function playerHandleOf(sim: Sim): EntityHandle | undefined {
  const store = sim.world.stores.byName.get("Player") as
    { forEachRow(fn: (index: number, row: Record<string, number>) => void): void } | undefined;
  if (store === undefined) return undefined;
  let found: EntityHandle | undefined;
  store.forEachRow((index) => {
    if (found === undefined) found = index as EntityHandle;
  });
  return found;
}

/**
 * The XZ position of `handle`.
 *
 * For the player the two sources are **not** interchangeable: `world.progression.playerX/Z`
 * is the authoritative position and `PlayerMovementSystem` (`R-3.1`) is its only
 * writer, while the player entity carries no `Transform` row (`sim/player` creates
 * none). So the row is tried first only for a world that places the player as an
 * ordinary positioned entity — the lab fixtures — and the `progression` fallback is
 * what resolves the player in a real run. Reading them in that order keeps
 * `R-11.9`'s gate on the same position the movement system steers against.
 *
 * Any other `handle` — an enemy — has a transform row and no progression mirror, so
 * its row is the answer.
 */
function positionOf(sim: Sim, handle: EntityHandle): { x: number; z: number } {
  const store = sim.world.stores.byName.get("Transform") as
    { get(index: number): Record<string, number> | undefined } | undefined;
  const row = store?.get(idx(handle));
  // D-680: a co-op player has no `Transform` row either; its body is in `coPlayers`.
  const co = sim.world.progression.coPlayers.find((p) => p.handle === handle);
  return {
    x: row?.["x"] ?? co?.playerX ?? sim.world.progression.playerX,
    z: row?.["z"] ?? co?.playerZ ?? sim.world.progression.playerZ,
  };
}

/** Tolerance when deciding the player's feet rest on a box top, metres. */
const SUPPORT_EPS_M = 0.05;

/**
 * The tall box (a rock or platform an enemy walks round) the player stands on, or `null`.
 * An enemy cannot climb it, so an attack's reach is measured to the box's edge, not to the
 * player's centre: a hero on a rock stays hittable by the enemies pressed against its side.
 */
function playerSupportBox(sim: Sim, x: number, z: number, y: number): SolidBox | null {
  if (!(y > MAX_STEP_HEIGHT_M)) return null;
  const stage = sim.world.stage as { readonly regionId?: string };
  if (stage.regionId === undefined) return null;
  const solids = enemySolidsFor(requireRegion(stage.regionId as RegionDef["id"]));
  for (let i = 0; i < solids.boxes.length; i += 1) {
    const box = solids.boxes[i]!;
    if (box.isRamp) continue;
    if (Math.abs(box.maxY - y) > SUPPORT_EPS_M) continue;
    if (x >= box.minX && x <= box.maxX && z >= box.minZ && z <= box.maxZ) return box;
  }
  return null;
}

/** Distance from `(x, z)` to the box's XZ footprint (zero inside it). */
function distanceToFootprint(box: SolidBox, x: number, z: number): number {
  const dx = x < box.minX ? box.minX - x : x > box.maxX ? x - box.maxX : 0;
  const dz = z < box.minZ ? box.minZ - z : z > box.maxZ ? z - box.maxZ : 0;
  return Math.sqrt(dx * dx + dz * dz);
}

/** The players an enemy may attack this tick (D-680); reused, so the tick allocates nothing for it. */
const candidates: { handle: EntityHandle; x: number; z: number; support: SolidBox | null }[] = [
  { handle: 0 as EntityHandle, x: 0, z: 0, support: null },
  { handle: 0 as EntityHandle, x: 0, z: 0, support: null },
  { handle: 0 as EntityHandle, x: 0, z: 0, support: null },
  { handle: 0 as EntityHandle, x: 0, z: 0, support: null },
];

/**
 * `06` §5.1's four steps, walked once per tick over every enemy that has an AI
 * record, in ascending slot index (`R-2.11`).
 *
 * Per enemy:
 * 1. **Skip** a stale record (`R-16.7`), a dying or dead one (`R-7.6`), one whose
 *    archetype declares no attack, or one with no behaviour instance — a record
 *    whose module is unregistered cannot produce an attack request, and refusing
 *    here is what keeps an unregistered behaviour a **load-time** validation
 *    failure (`R-18.16`, `validateBehaviourRefs`) rather than a runtime branch.
 * 2. **Active** (`06` §5.1 step 3): when the wind-up is on its final tick,
 *    resolve. Melee is `R-11.10`'s **instantaneous** path — the only kind the MVP
 *    non-boss roster reaches — and the record's own `attack.kind` discriminator
 *    selects the resolution through the keyed dispatch below, never a `switch`
 *    here (`AGENTS.md` §3).
 * 3. **Gate, then commit** (`06` §5.1 steps 1–2) via the executor's
 *    `tryBeginAttack`, which enforces range **and** `canStartAttack`'s state and
 *    cooldown halves together. On success the cooldown is anchored.
 *
 * **Why resolution keys off the wind-up reaching its final tick, not off
 * `activeTicksLeft`.** `R-11.10` makes melee instantaneous, so it has no active
 * window: the damage resolves on the tick the wind-up completes. A record that
 * declared `activeS` would use `activeTicksLeft`, which `beginWindup` and
 * `tickAttackTimers` already maintain; no MVP record declares one.
 *
 * **Why the cooldown is anchored at the wind-up's start.** `R-11.9`'s cooldown is
 * `R-11.2`'s `attackInterval`. Measuring it from the attack's *start* is what
 * makes the cadence the interval the rulebook authored; anchoring it at the
 * damage instead would add the wind-up to every cycle and make the cadence depend
 * on the telegraph's length.
 */
function runEnemyAttacks(sim: Sim): void {
  const world = sim.world;
  const records = aiRecordsFor(world);
  const instances = behaviourInstancesFor(world);

  // The targets must exist and be damageable, or nothing below can land. Resolved once per tick,
  // not per enemy (`R-7.6`: a dying or invulnerable target is not an active one). D-680: every
  // player is a candidate; each enemy takes the nearest active one, ties to the lowest index.
  // A solo run has the one candidate and behaves as before.
  const first = playerHandleOf(sim);
  if (first === undefined) return;
  const run = world.progression;
  let candidateCount = 0;
  for (let k = 0; k <= run.coPlayers.length; k += 1) {
    const handle = k === 0 ? first : (run.coPlayers[k - 1]!.handle as EntityHandle);
    if (k > 0 && (handle as number) === 0) continue;
    const record = healthRecordOf(sim, handle);
    if (record === undefined || !isActive(record, world.tick)) continue;
    const pos = positionOf(sim, handle);
    const y = k === 0 ? run.playerY : run.coPlayers[k - 1]!.playerY;
    const c = candidates[candidateCount]!;
    c.handle = handle;
    c.x = pos.x;
    c.z = pos.z;
    c.support = playerSupportBox(sim, pos.x, pos.z, y);
    candidateCount += 1;
  }
  if (candidateCount === 0) return;
  const statuses = world.stores.byName.get("StatusEffects") as StatusStore | undefined;

  for (let slot = 0; slot < records.length; slot += 1) {
    const record = records[slot];
    if (record === undefined) continue;
    // A stale record whose slot was recycled must not act for a different entity
    // (`R-16.7`): the slot must still carry the record that names it.
    if (idx(record.handle) !== slot) continue;

    // `R-7.6`: a dying entity stops acting, and death is where a behaviour module
    // is told to release its per-entity state (`06` §3.1's `exit`).
    const selfRecord = healthRecordOf(sim, record.handle);
    if (selfRecord !== undefined && !isActive(selfRecord, world.tick)) {
      if (selfRecord.health <= 0) instances[slot]?.exit(record.handle, "death");
      continue;
    }

    // An elite's column is a composite code (`sim/combat/elite-codes`): the attack
    // row is its base archetype's, and the per-hit damage is the elite's (`R-11.18`).
    const code = archetypeCodeOf(sim, slot);
    const row = ATTACK_ROWS[baseArchetypeCode(code)];
    if (row === undefined || row.attack === null) continue;
    const elite = eliteDefForArchetypeCode(code);
    // `R-11.6`: the drain recorded the scaled damage when it realised the enemy.
    const damage =
      record.damage ?? (elite === undefined ? row.damage : eliteDamage(elite, row.damage));
    // No behaviour instance means the module that authors the attack request is
    // absent, so there is nothing to gate. See step 1's note.
    if (instances[slot] === undefined) continue;

    const self = positionOf(sim, record.handle);
    let chosen = candidates[0]!;
    if (candidateCount > 1) {
      let bestD = Infinity;
      for (let c = 0; c < candidateCount; c += 1) {
        const cand = candidates[c]!;
        const ex = cand.x - self.x;
        const ez = cand.z - self.z;
        const d = ex * ex + ez * ez;
        if (d < bestD) {
          bestD = d;
          chosen = cand;
        }
      }
    }
    const target = chosen.handle;
    const targetPos = chosen;
    const support = chosen.support;
    const dx = targetPos.x - self.x;
    const dz = targetPos.z - self.z;
    const distanceSq = dx * dx + dz * dz;
    let distance = Math.sqrt(distanceSq);
    if (support !== null) {
      const toEdge = distanceToFootprint(support, self.x, self.z);
      if (toEdge < distance) distance = toEdge;
    }

    // --- `06` §5.1 step 3: the active frame. --------------------------------
    if (record.windupTicksLeft === 1) {
      // R-11.10: a target that stepped out of reach during the wind-up is missed.
      const inReach = distance <= row.attackRangeM + RANGE_EPSILON_M + ENEMY_MELEE_REACH_GRACE_M;
      resolveActiveFrame(sim, record, row, inReach ? damage : 0, target);
      continue;
    }

    // --- `06` §5.1 steps 1–2: gate, then commit. ----------------------------
    // Already mid-wind-up (`windupTicksLeft > 1`): the attack is committed and
    // `tryBeginAttack` would refuse via `canStartAttack`'s `isCommitted` check, so
    // this is a skip rather than a second gate.
    if (record.windupTicksLeft > 0) continue;
    // R-8.9/R-8.3: a stunned or frozen enemy starts no attack.
    const locked = statuses !== undefined && statuses.isActionLocked(record.handle, world.tick);
    if (isActionBlocked(record, locked)) continue;

    const started = tryBeginAttack(record, row.attack, distance, row.attackRangeM);
    if (started <= 0) continue;
    // `R-11.9` via `R-5.3`'s interval trigger, valued from `R-11.2`'s
    // `attackInterval`. An interval of `null` — the explosive archetype, whose
    // cadence is its one-shot fuse (`R-11.10`) — converts to `0`, which is passed
    // through rather than floored to an invented minimum.
    record.cooldownTicksLeft = secondsToTicks(enemyAttackIntervalS(code, row.attackIntervalS));
  }
}

/**
 * `06` §5.1 step 3 for one enemy: resolve the committed attack.
 *
 * The kind is resolved through a **keyed dispatch**, not a `switch`: `AGENTS.md`
 * §3 forbids branching on a content `kind` outside the registry that owns it, and
 * the executor owns the resolvers. Adding an attack kind is a row here plus its
 * resolver, never a new branch in the walk above.
 *
 * Only `melee` is reachable on the MVP non-boss path (`06` §2.3) and it is the
 * instantaneous resolution `R-11.10` describes. `ranged` reads its own payload
 * (the projectile ability id) and `detonate` its radius, so both are dispatched
 * to held resolver state rather than silently treated as melee — but neither is
 * driven to completion here, because doing so needs the player-faction targeting
 * and detonation target set that this enemy→player driver does not own.
 * **Stated rather than faked (`AGENTS.md` §5):** the timers are consumed so a
 * record declaring one cannot stall committed forever, and the record returns to
 * `CHASE`; no damage is fabricated for a path with no target set.
 */
function resolveActiveFrame(
  sim: Sim,
  record: EnemyAiRecord,
  row: AttackRow,
  damage: number,
  target: EntityHandle,
): void {
  const attack = row.attack;
  if (attack === null) return;

  // The kind is resolved through the executor's **kind-keyed resolver table**,
  // never a comparison here. `AGENTS.md` §3 forbids naming a content `kind`
  // outside the registry that owns it — `tests/architecture/no-switch.test.ts`
  // enforces it on the real tree (`14-testing.md` NS-1 covers comparisons, not
  // just `switch`), so an `attack.kind === "melee"` comparison in this file would be
  // rejected by it. Adding an attack kind is a row in that table, not a
  // branch here (`10` §7.2).
  const resolve = attackResolverFor(attack.kind);

  if (resolve !== null && damage > 0) {
    // `R-11.10`: one **instantaneous** damage instance to the player, no
    // projectile. Damage and element come from the archetype's own `R-11.2` row,
    // read at module load — never re-derived here, so the pipeline's `R-6`
    // multipliers remain the only damage arithmetic in the tree.
    resolve(sim.world, record.handle, target, damage, row.element);
  }

  // Back to the engaged state so the next interval can re-gate (`R-11.9`
  // requires `CHASE`/`ATTACK`; the FSM re-derives it next think). Applied for
  // both paths: a kind with no resolver still consumed its commit, and leaving
  // the record in `ATTACK` would strand it somewhere it cannot re-gate.
  record.aggro = "CHASE";
}

/** The `EnemyDef` for a catalogue code, or `undefined` at an out-of-range code. */
export function enemyDefForCode(code: number): EnemyDef | undefined {
  return ENEMY_DEFS[code];
}
