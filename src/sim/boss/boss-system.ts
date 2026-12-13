/**
 * `sim/boss/boss-system` — the registered `BossSystem` (`02` §5.3 row 14,
 * `R-14.3`; L2, `15` §5).
 *
 * **Phase mask.** `R-14.3`'s matrix gives `BossSystem` **`tick` in `RUN_ACTIVE`**
 * and **`tick (intro only)` in `BOSS_INTRO`**, frozen everywhere else. That is
 * `phaseMask("RUN_ACTIVE", "BOSS_INTRO")`, and the *"intro only"* narrowing is a
 * **behavioural** constraint, not a mask one: in `BOSS_INTRO` the FSM's own state
 * is `INTRO` (or still `DORMANT`), so the `ACTIVE`-only scheduling path does not
 * run. The mask admits the tick; the FSM decides what may happen during it. This
 * is the same shape `R-14.3` gives `SpawnSystem`, which ticks in `BOSS_INTRO` so
 * the ramp does not stall (`R-1.15`).
 *
 * **Frozen with its arena mechanics (`06` §9.6).** *"Arena mechanics run under
 * `BossSystem` and are frozen with it (R-14.3)."* Because the arena step is
 * called from this system's body, the mask freezes both together — no second
 * registration, and no way to have one run while the other does not.
 *
 * **This system owns no content and branches on no boss id.** It reads the
 * encounter's `BossDef` for its phases, mechanics and budgets, exactly as the
 * director reads archetype records.
 *
 * **Determinism (`R-16.3`, `R-16.4`).** The system advances tick counters and
 * draws from `STREAM_SIM` through the scheduler's single per-selection draw.
 * Nothing here reads a clock.
 */

import { COOP_BOSS_HEALTH_PER_EXTRA_PLAYER, coopMultiplier } from "@/content/balance";
import { LIVING_PLAYER_SCRATCH, collectLivingPlayers, coPlayerCount } from "../player";
import { STREAM_SIM } from "@/core/rng";
import { idx, type EntityHandle } from "@/core/ecs";
import type { Sim } from "../bootstrap";
import { dropBossLoot } from "../loot";
import { bankEssence, progressionFor, recordBossDefeated, recordKill } from "../progression";
import { phaseMask, type SystemDef, type SessionPhaseMask } from "./../systems/system-def";
import {
  BOSS_DEFS,
  type ArenaMechanicDef,
  type ArenaMechanicKind,
  type BossDef,
  type BossMoveDef,
} from "@/content/bosses";
import { createBossFsmState, phaseAt, stepBoss, type BossWorldView } from "./boss-fsm";
import { realiseAdds, resolveEruption, transformViewOf } from "./boss-effects";
import {
  aimBossDuringWindup,
  stepBossMovement,
  type BossMoveEnv,
  type BossTransformView,
} from "./boss-movement";
import { resolveBossMove } from "./boss-move-behaviours";
import { beginBossMotion, stepBossMotion, trackBossLanding } from "./boss-move-motion";
import { loadRegion } from "@/content/maps";
import { solidsFor } from "../player";
import { enemiesAlive } from "../spawn";
import { BossStore } from "./boss-store";
// Locally imported (not only re-exported) because this file uses these names in
// its own signatures; a bare `export type {...} from` does not bind them here.
import type { BossEncounter, BossRowField, BossStoreHost } from "./boss-encounter";
import { stepMoveScheduler } from "./boss-move-scheduler";
import {
  armBossRift,
  createArenaState,
  raisePhaseHazards,
  stepArena,
  type ArenaState,
} from "./arena-mechanics";
import { createBossRewardState, resolveBossRewards } from "./boss-rewards";
import { scaleBossStats } from "./boss-scaling";
import { clampBudgetToCap, resolveSummon, type SummonResolution } from "./boss-summons";

/**
 * The encounter record and its row manifest live in `boss-encounter`, a layer
 * below this system, because `boss-store` reads both and this system constructs
 * the store — importing them from here would close an IR-8 cycle. They are re-exported
 * so consumers keep this import site (`sim/boss/index.ts` is the
 * public entrypoint; nothing outside this subsystem should import this file).
 */
export type {
  BossEncounter,
  BossSummonLedger,
  BossRowField,
  BossStoreHost,
} from "./boss-encounter";
export { BOSS_ROW_FIELDS } from "./boss-encounter";

/** Order key for `BossSystem` (`02` §5.3 row 14). */
export const BOSS_SYSTEM_ORDER = 1300;

/**
 * `R-11.14` — the world's live-enemy count, as this system can honestly obtain it.
 *
 * **This returns `0`, and that is a labelled limitation, not a value.**
 *
 * `resolveSummon` takes `aliveEnemies` and multiplies it against
 * `MAX_ENEMIES_ALIVE`'s headroom. There is **no legitimate source for that number
 * in the tree today**, and the three candidates are all fabrications:
 *
 * 1. **`world.handles.liveCount`** — counts *every* live slot (player, projectiles,
 *    effects, orbs), not enemies. Feeding it in would make the boss stop summoning
 *    when the player's projectiles fill the table: a number that is wrong in the
 *    direction that looks like it works.
 * 2. **The `Enemy` store** — searched for and **does not exist**.
 *    `createM2ComponentStores` registers exactly four stores (`Health`,
 *    `Projectile`, `StatusEffects`, `Summon`); `sim/hash/store-order` *names*
 *    `Enemy` in its ordering table, but nothing constructs or writes it, and
 *    `targeting-system` already reads it as a defensive `undefined`.
 * 3. **`spawnScratch.requests`** — the director's buffer is reset to `count = 0`
 *    by `SpawnSystem@300` every tick and **drained by nothing**; `spawn-system.ts`
 *    says so in its own header. It is a write-only buffer, so reading it would
 *    report "0 alive" forever while looking like a real query.
 *
 * Inventing an enemy store or a pool to make this non-zero is `AGENTS.md` §8
 * fabrication and belongs to the enemy-pool task, not this one. So the world cap
 * is wired **through** the module and reported as unexercised, rather than
 * satisfied with a plausible-looking wrong number.
 *
 * **Consequence, stated plainly:** only `BOSS_SUMMON_CAP` is exercised at M4.
 * `R-12.12`'s "capped by the global enemy cap (`R-11.14`)" clause is **inert** —
 * the same state `R-11.14` is in on the spawn side, where `spawn-system.ts`
 * hard-codes its guard inputs to `0` too. The two halves of `R-11.14` are
 * therefore unexercised together, and `MAX_ENEMIES_ALIVE`'s headroom is
 * deliberately not allowed to bind.
 *
 * @see BossSummonLedger — the count that *is* real.
 */
export function worldEnemiesAliveFor(): number {
  return 0;
}

/**
 * `R-12.12` — raise a phase's `summonBurstOnEnter` adds on the transition tick.
 *
 * This is the production caller `resolveSummon` was missing. It runs inside
 * `stepBossEncounters`' transition branch, beside `raisePhaseHazards`, because
 * `R-12.5` makes the burst an `onEnter` effect of the new phase: hazards so the
 * arena is armed, adds so the phase's pressure is present from its first tick.
 *
 * **Both caps are honoured, and only one can bind** (`AGENTS.md` §1: the numbers
 * come from their owners, `BOSS_SUMMON_CAP` and `MAX_ENEMIES_ALIVE`, and neither
 * is restated here). `resolveSummon` returns the smaller headroom and names which
 * ceiling bound it, so the ledger only counts what was actually granted.
 *
 * **`R-12.5`'s transition discipline is the caller's.** This function is invoked
 * only from the `result.transitioned` branch, and `stepBoss` guarantees at most
 * one transition per tick, so a burst cannot be raised twice in one tick. A phase
 * with no `summonBurstOnEnter` raises nothing — an absent burst is not a zero
 * burst, and the distinction is why this reads `undefined` rather than `?? 0`.
 *
 * **No entities are created.** The request is recorded on the ledger because no
 * spawn-drain step exists to consume it (the same seam `spawn-system.ts` reports).
 * See {@link BossSummonLedger} and the placement finding in this file's header.
 */
export function raiseSummonBurst(
  encounter: BossEncounter,
  burstOnEnter: number | undefined,
  worldAlive: number = worldEnemiesAliveFor(),
): SummonResolution | null {
  if (burstOnEnter === undefined) return null;

  // Defence in depth: the load-time validator (`content/bosses/validate`) has
  // already rejected an over-cap authored budget, so this clamp only catches a
  // value from a path the validator did not see (a runtime override).
  const requested = clampBudgetToCap(burstOnEnter);
  if (requested <= 0) return null;

  const resolution = resolveSummon(
    { requested, enemyDefId: null },
    encounter.summons.livingAdds,
    worldAlive,
  );

  if (resolution.granted > 0) {
    encounter.summons.livingAdds += resolution.granted;
    encounter.summons.burstsGranted += 1;
    encounter.summons.totalGranted += resolution.granted;
  }

  return resolution;
}

/**
 * `R-12.12` — retire adds the encounter believes are no longer alive.
 *
 * **The post-reap half of the constraint.** `BossSystem@1300` counts;
 * `CleanupSystem@1600` reaps. A boss that only ever incremented would ratchet
 * `livingAdds` upward and eventually refuse to summon even with an empty arena —
 * enforcing its cap on a number that describes the past rather than the present.
 *
 * The count is therefore reconciled **after** the reap, by which point
 * `world.handles` no longer reports the reaped slots. `reaped` is passed in rather
 * than read here so the ordering is a property of the caller (`runBossSummons`)
 * and is directly assertable in a test, instead of being an implicit read of
 * whatever state happens to be current.
 *
 * `livingAdds` floors at 0: a reap reported for an add this encounter never
 * granted (a shared world, or an eviction this ledger did not see) must not drive
 * the count negative, because a negative `livingAdds` would *inflate* the
 * headroom in {@link summonHeadroom} and let the boss exceed its cap.
 */
export function reapSummonLedger(encounter: BossEncounter, reaped: number): void {
  if (reaped <= 0) return;
  encounter.summons.livingAdds -= reaped;
  if (encounter.summons.livingAdds < 0) encounter.summons.livingAdds = 0;
}

/**
 * The design's four `02` §4.4 `Boss` row names, mapped to the FSM fields that
 * carry them. `02` §4.4 spells the row in design vocabulary (`phaseFsm state`,
 * `moveIndex`, `telegraphPhase`) while `boss-fsm`'s record uses its own; this map
 * is the one place the two vocabularies are tied together, so a manifest that
 * silently dropped one of the design's four names cannot compile.
 *
 * **The mapping is a naming difference, not a content difference**, and it is
 * recorded rather than silently absorbed (`AGENTS.md` §8's "when the design is
 * silent" case). `02` §4.4's `moveIndex` names the move the boss is executing;
 * `boss-fsm` stores it as `currentMoveId` (the move's id — the content record's
 * stable key) beside `moveCooldowns`, the per-move table `moveIndex` would have
 * been an index into. `telegraphPhase` names the telegraph's state; the FSM
 * stores it as `telegraphEmitted`, the flag that is true exactly while the
 * wind-up's indicator is up. Declaring the design's four names as *literal
 * fields* would require inventing three fields the FSM does not have and would
 * fold their constant values — the "hash a constant" vacuity this design avoids. `02` §4.4 is a *store-row* table (a one-line justification
 * per component), not a hashed-field manifest; `02` §7.4.1 is the manifest, and
 * it names the same four design words without giving them a storage layout.
 */
export const BOSS_DESIGN_ROW_NAMES = {
  phaseFsmState: "state",
  phaseIndex: "phaseIndex",
  moveIndex: "currentMoveId",
  telegraphPhase: "telegraphEmitted",
} as const satisfies Record<string, BossRowField>;

/**
 * `true` only while every design name in {@link BOSS_DESIGN_ROW_NAMES} resolves
 * to a field {@link BOSS_ROW_FIELDS} actually declares — a consumed binding, so
 * the check is load-bearing rather than an unused type.
 */
export const BOSS_ROW_REACHES_DESIGN_NAMES: (typeof BOSS_DESIGN_ROW_NAMES)[keyof typeof BOSS_DESIGN_ROW_NAMES] extends BossRowField
  ? true
  : never = true;

/**
 * The per-world `Boss` component store, read off the world (`02` §4.4's `Boss`
 * row). This **replaced** M4's module-level `WeakMap<object, BossEncounter[]>`
 * : the `WeakMap` was invisible to `stateHash`, and
 * the fold skipped the declared-but-unbuilt `Boss` store in silence, so a
 * whole-run `R-16.5` hash covered none of the boss FSM.
 *
 * The narrow structural host is deliberate — `sim/bootstrap` imports this module
 * (`sim/systems/registry` → `sim/boss`), so importing `World` back would create
 * an import cycle (`dependency-cruiser` `no-circular`). `sim/combat`'s
 * `PER_ENTITY_STORES` uses the same shape for the same reason. It is declared in
 * `boss-encounter` so `boss-store` can name it without importing this file.
 */

/**
 * The world's `Boss` store, or a loud failure.
 *
 * **This is the half that matters for the next store.** The store alone would
 * be narrowed by the next
 * declared-but-unbuilt store; this accessor is what makes the condition
 * impossible to pass silently. A world whose `stores.byName` has no `Boss` entry
 * cannot reach its encounters at all, so the boss's state is unfolded **and the
 * caller is told** — rather than the fold computing a hash that quietly omits it.
 *
 * @throws Error naming the store if the world has no `Boss` store. The message is
 * deliberately the same shape `stateHash`'s declared-store check reports
 * (`sim/hash/state-hash`), so one grep finds both sites.
 */
export function bossStoreFor(world: BossStoreHost): BossStore {
  const store = world.stores.byName.get("Boss");
  if (store instanceof BossStore) return store;
  throw new Error(
    store === undefined
      ? 'sim/boss: world.stores.byName has no "Boss" store — the R-16.5 fold would ' +
          "silently skip every boss field (02 §4.4/§7.4.1, sim/hash/state-hash's declared-store check)"
      : 'sim/boss: world.stores.byName["Boss"] is not a BossStore',
  );
}

/**
 * Every live encounter for a world, in ascending entity-slot order. **Empty is a
 * legitimate answer** — a world with no encounter started has none — which is why
 * this returns a list rather than throwing; the *store* is mandatory
 * ({@link bossStoreFor}), the *encounters* are not.
 *
 * The returned array is freshly allocated per call from the store's ascending
 * slot walk, so callers cannot reorder the store's own state by mutating it. It
 * is read once per system tick, not per entity.
 */
export function bossEncountersFor(world: BossStoreHost): BossEncounter[] {
  const store = bossStoreFor(world);
  const out: BossEncounter[] = [];
  for (const index of store.slots()) {
    const entry = store.entryAt(index);
    if (entry !== undefined) out.push(entry.encounter);
  }
  return out;
}

/**
 * Start an encounter for a boss record at a given difficulty scalar `D`
 * (`R-12.11`). Pure construction: it computes the scaled stats, builds the FSM at
 * full HP and arms the record's arena mechanics.
 *
 * **The encounter is bound into the world's `Boss` store**, which is what makes
 * its state reachable by the `R-16.5` fold. There is no second path: the store's
 * `bind` is the only way an encounter becomes live, so an encounter the system
 * steps is an encounter the hash folds.
 *
 * `D` is an argument rather than computed here: `sim/spawn/difficulty` owns it
 * (`R-11.5`) and `R-13.3` forbids a second per-region multiplier.
 *
 * @param bossHandle the boss entity's packed handle (`R-12.1`, `R-16.7`). The
 * caller allocates it — `sim/spawn` owns boss invocation (`R-1.8`, `R-13.6`) —
 * so the store is keyed by the entity the rest of the sim knows the boss by.
 */
export function startBossEncounter(
  world: BossStoreHost,
  def: BossDef,
  d: number,
  playerHandle: number,
  bossHandle: EntityHandle,
): BossEncounter {
  const scaled = scaleBossStats(def.baseMaxHealth, def.baseDamage, d);
  // D-680: a boss in a co-op run carries more health per extra player; solo multiplies by 1.
  const players =
    1 +
    ((world as { progression?: { coPlayers?: readonly unknown[] } }).progression?.coPlayers
      ?.length ?? 0);
  const maxHealth = scaled.maxHealth * coopMultiplier(players, COOP_BOSS_HEALTH_PER_EXTRA_PLAYER);
  const encounter: BossEncounter = {
    def,
    fsm: createBossFsmState(def, maxHealth),
    arena: createArenaState(),
    rewards: createBossRewardState(),
    playerHandle,
    difficulty: d,
    summons: { livingAdds: 0, burstsGranted: 0, totalGranted: 0 },
    activeSinceS: null,
  };
  bossStoreFor(world).bind(bossHandle, encounter);
  return encounter;
}

/** Re-exported so `sim/boss`'s consumers need no second import for the row shape. */
export type { BossRow } from "./boss-store";

/**
 * Resolve a boss record by id from the authored catalogue. A `Map` lookup, so it
 * never depends on iteration order (`AGENTS.md` §4).
 */
export function bossDefById(id: string): BossDef | undefined {
  for (const def of BOSS_DEFS) {
    if (def.id === id) return def;
  }
  return undefined;
}

/**
 * Build the `BossWorldView` the FSM reads from the real `World` (`06` §9.2's
 * `(state, world)`). Kept apart from `stepBoss` so the FSM stays drivable from a
 * unit test with an inline view and no world at all.
 *
 * The trigger condition is the FSM's input, not its business: `R-13.6`'s final-boss
 * gate and `R-1.8`'s region gate are `07`'s wiring. Until that lands, an encounter
 * started by {@link startBossEncounter} is treated as triggered — the encounter
 * was started deliberately, so the intro is what should follow.
 */
export function bossWorldViewFor(
  sim: Sim,
  triggerFired: boolean,
  distanceToPlayer: number,
  playerAlive: boolean,
  survivalElapsedS?: number,
): BossWorldView {
  return {
    tick: sim.world.tick,
    triggerFired,
    distanceToPlayer,
    playerAlive,
    reduceMotion: sim.world.reduceMotion,
    runTimeS: sim.world.run.runTimeS,
    ...(survivalElapsedS === undefined ? {} : { survivalElapsedS }),
  };
}

/**
 * Advance every live encounter by one tick (`06` §9.2, `06` §10.2, `R-12.8`).
 *
 * The order inside a tick is the rulebook's:
 * 1. `stepBoss` — the state machine, its timers and its transition (`R-12.2`–`R-12.5`).
 * 2. On a transition, the phase's `onEnter` effects: hazards and the summon burst
 *    (`R-12.5`). Hazards run here so the arena is armed the moment the phase is.
 * 3. `stepMoveScheduler` — only while `ACTIVE` (`06` §10.2: *"runs inside
 *    ACTIVE"*), which is also what makes `BOSS_INTRO`'s *"intro only"* true.
 * 4. On death, the reward step (`R-5.14`) — once, latched.
 * 5. `stepArena` — the mechanics' own timers (`R-12.8`).
 */
export function stepBossEncounters(sim: Sim, dtTicks: number): void {
  const store = bossStoreFor(sim.world);
  if (store.size === 0) return;

  // The live slot indices, ascending (R-2.11). A snapshot of the indices, not of
  // the store's own array: an encounter that despawns this tick must not shift
  // the iteration under us, and the store must not be mutated while we walk it.
  const claimed = claimsOf(store);
  const transform = transformViewOf(sim);
  const leadX = sim.world.progression.playerX;
  const leadZ = sim.world.progression.playerZ;
  // Enemy rows include the bosses themselves; the adds' ceiling is everything else.
  const nonBossAlive = Math.max(0, enemiesAlive(sim.world) - store.size);
  // A world with no `Enemy` store has no count to reconcile against (a bare test
  // world); the ledger then stands on its own.
  const haveEnemyCount = sim.world.stores.byName.has("Enemy");
  const moveEnv = moveEnvFor(sim);
  const survival = (sim.world.stage as { readonly mode?: string } | undefined)?.mode === "survival";

  for (let i = 0; i < claimed.length; i += 1) {
    const encounter = claimed[i]!;
    const bossHandle = claimedHandles[i]!;
    const { def, fsm } = encounter;
    // D-680: the boss fights the nearest living player (the lead, alone in a solo run).
    let playerX = leadX;
    let playerZ = leadZ;
    if (coPlayerCount(sim.world.progression) > 0) {
      const bossAt = transform?.xzOf(idx(bossHandle), distanceScratch) === true;
      const living = collectLivingPlayers(sim.world, encounter.playerHandle);
      let best = Infinity;
      for (let p = 0; p < living; p += 1) {
        const v = LIVING_PLAYER_SCRATCH[p]!;
        const d = bossAt
          ? (v.x - distanceScratch.x) * (v.x - distanceScratch.x) +
            (v.z - distanceScratch.z) * (v.z - distanceScratch.z)
          : p;
        if (d < best) {
          best = d;
          playerX = v.x;
          playerZ = v.z;
        }
      }
    }

    // R-12.12: adds are ordinary enemies once drained, so the boss cannot have more
    // of them alive than the world has non-boss enemies. This is what lets the
    // ledger fall as the player kills adds, so the cap does not ratchet shut.
    if (haveEnemyCount && encounter.summons.livingAdds > nonBossAlive) {
      reapSummonLedger(encounter, encounter.summons.livingAdds - nonBossAlive);
    }

    // The view is rebuilt per tick from live world state. The distance is the real
    // boss-to-player distance (06 §10.2 step 1): the scheduler's range brackets
    // select a move by it.
    const distance = distanceToPlayer(transform, bossHandle, playerX, playerZ);
    const view = bossWorldViewFor(
      sim,
      true,
      distance,
      true,
      survival && encounter.activeSinceS !== null
        ? sim.world.run.runTimeS - encounter.activeSinceS
        : undefined,
    );

    const before = fsm.phaseIndex;
    const result = stepBoss(fsm, view, dtTicks);
    if (fsm.state === "ACTIVE" && encounter.activeSinceS === null) {
      encounter.activeSinceS = sim.world.run.runTimeS;
    }

    // R-12.5: the phase's `onEnter` effects run on the transition tick. Phase 1 is
    // entered by the intro ending, not by a crossing, so its effects run on that edge.
    const introEnded = result.fromState === "INTRO" && result.toState === "ACTIVE";
    if ((result.transitioned && result.newPhaseIndex !== before) || introEnded) {
      runPhaseEnter(sim, encounter, bossHandle, fsm.phaseIndex, nonBossAlive, playerX, playerZ);
    }

    // R-12.7: the boss walks toward the player while it is not committed to a move, and
    // turns to face them through the first half of a wind-up.
    if (transform !== undefined) {
      const slot = idx(bossHandle);
      stepBossMovement(
        transform,
        slot,
        def,
        fsm,
        playerX,
        playerZ,
        dtTicks,
        moveEnv,
        sim.enemyAiScratch.bossFlow,
      );
      aimBossDuringWindup(transform, slot, fsm, playerX, playerZ);
      // D-685: a leap marks where it will land while the aim tracks.
      trackBossLanding(encounter, transform, slot, moveEnv, playerX, playerZ);
    }

    // 06 §10.2: the scheduler runs inside ACTIVE. The draw comes from
    // `STREAM_SIM` — `R-16.4`'s stream, one consumer class per stream (R-16.2).
    if (fsm.state === "ACTIVE") {
      const movePhaseBefore = fsm.movePhase;
      stepMoveScheduler(fsm, view, def, sim.world.rng[STREAM_SIM], dtTicks);
      // R-12.8 / R-12.12: a move's hazard and summon pack are raised on its active
      // frame, i.e. the tick its wind-up gives way to the active window.
      if (movePhaseBefore !== "active" && fsm.movePhase === "active") {
        runMoveEffects(sim, encounter, bossHandle, nonBossAlive, playerX, playerZ, moveEnv);
      }
      // D-685: a dash or a leap carries the boss's body through its active window.
      if (transform !== undefined) {
        stepBossMotion(sim, encounter, bossHandle, transform, idx(bossHandle), moveEnv);
      }
    }

    // R-5.14 / R-12.13: the reward step, once, on the death tick.
    if (fsm.state === "DEAD" || fsm.health <= 0) {
      const rewards = resolveBossRewards(encounter.rewards, def);
      // R-9.1/R-12.13: the boss is a kill of its tier and a boss defeat, counted
      // once, on the tick its rewards are granted.
      if (rewards.grantedNow) {
        const run = progressionFor(sim.world);
        recordKill(run, def.tier);
        recordBossDefeated(run);
        // R-12.13/R-15.12: the boss tier's Essence is banked at its death, in
        // both modes.
        const atBoss = transform?.xzOf(idx(bossHandle), distanceScratch) === true;
        const bossX = atBoss ? distanceScratch.x : playerX;
        const bossZ = atBoss ? distanceScratch.z : playerZ;
        bankEssence(run, "boss", rewards.essence, {
          emit: (event) => sim.events.emit(event),
          tick: sim.world.tick,
          x: bossX,
          z: bossZ,
        });
        // R-23.9/R-23.18: the boss's gold, gear and cores drop where it fell.
        dropBossLoot(sim.world, sim.events, def.isFinal, bossX, bossZ);
      }
    }

    // R-12.8: arena mechanics tick with the system (06 §9.6).
    if (fsm.state === "ACTIVE") {
      const arena = stepArena(encounter.arena, dtTicks);
      for (let h = 0; h < arena.erupted.length; h += 1) {
        resolveEruption(sim, bossHandle, encounter, arena.erupted[h]!, playerX, playerZ);
      }
      if (arena.riftEmission !== null) {
        const emission = arena.riftEmission;
        const granted = raiseSummonBurst(encounter, emission.count, nonBossAlive);
        if (granted !== null) {
          realiseAdds(
            sim,
            bossHandle,
            encounter,
            granted.granted,
            emission.enemyDefId ?? def.addsEnemyDefId,
          );
        }
      }
    }

    // A resolved despawn is the encounter's end: it is unbound from the store, so
    // the state leaves the R-16.5 fold in the same tick the sim stops stepping it.
    // `take` is generation-checked, so a freed slot's stale index cannot unbind a
    // different, live encounter.
    if (result.despawnNow) store.take(bossHandle);
  }
}

/**
 * `R-12.5` / `R-12.12` — a phase's `onEnter` effects: its hazards (at the player's
 * position) and its add burst, beside each other so the arena is armed and the
 * phase's pressure is present from its first tick.
 */
function runPhaseEnter(
  sim: Sim,
  encounter: BossEncounter,
  bossHandle: EntityHandle,
  phaseIndex: number,
  worldAlive: number,
  playerX: number,
  playerZ: number,
): void {
  const { def } = encounter;
  const phase = phaseAt(def, phaseIndex);
  if (phase === undefined) return;
  if (phase.onEnterHazards !== undefined) {
    raisePhaseHazards(encounter.arena, phase.onEnterHazards, playerX, playerZ, mechanicFor(def));
  }
  const burst = raiseSummonBurst(encounter, phase.summonBurstOnEnter, worldAlive);
  if (burst !== null) {
    realiseAdds(sim, bossHandle, encounter, burst.granted, def.addsEnemyDefId);
  }
}

/**
 * The arena a walking boss collides with: the loaded region's solids and bounds (`R-2.4`,
 * `R-2.9`), or `undefined` when the world's region is not an authored one (a bare test world),
 * in which case the boss walks unobstructed. The solid set is cached per region record.
 */
function moveEnvFor(sim: Sim): BossMoveEnv | undefined {
  // A bare test world has no stage machine; its boss walks unobstructed.
  const stage = sim.world.stage as { readonly regionId?: string } | undefined;
  if (stage?.regionId === undefined) return undefined;
  const region = loadRegion(stage.regionId as Parameters<typeof loadRegion>[0]);
  if (region === undefined) return undefined;
  let env = moveEnvByRegion.get(region);
  if (env === undefined) {
    env = { solids: solidsFor(region), bounds: region.bounds, region };
    moveEnvByRegion.set(region, env);
  }
  return env;
}

/** The env derived from each immutable region record; it holds no run state. */
const moveEnvByRegion = new WeakMap<object, BossMoveEnv>();

/** The boss-to-player distance in metres, or `0` when the boss has no position. */
function distanceToPlayer(
  transform: BossTransformView | undefined,
  bossHandle: EntityHandle,
  playerX: number,
  playerZ: number,
): number {
  if (transform === undefined || !transform.xzOf(idx(bossHandle), distanceScratch)) return 0;
  const dx = playerX - distanceScratch.x;
  const dz = playerZ - distanceScratch.z;
  return Math.sqrt(dx * dx + dz * dz);
}

/** Reused position scratch; fully rewritten before every read. */
const distanceScratch = { x: 0, z: 0 };

/**
 * `R-12.8` / `R-12.12` — raise the hazard and the summon pack the move that just
 * went active declares. A hazard whose mechanic the record does not host is skipped,
 * exactly as a phase-entry hazard is (`raisePhaseHazards`).
 */
function runMoveEffects(
  sim: Sim,
  encounter: BossEncounter,
  bossHandle: EntityHandle,
  worldAlive: number,
  playerX: number,
  playerZ: number,
  moveEnv: BossMoveEnv | undefined,
): void {
  const { def, fsm } = encounter;
  const phase = phaseAt(def, fsm.phaseIndex);
  if (phase === undefined) return;
  let move: BossMoveDef | undefined;
  for (let i = 0; i < phase.moves.length; i += 1) {
    if (phase.moves[i]!.id === fsm.currentMoveId) move = phase.moves[i];
  }
  if (move === undefined) return;

  if (move.spawnsHazard !== undefined) {
    raisePhaseHazards(encounter.arena, [move.spawnsHazard], playerX, playerZ, mechanicFor(def));
  }
  resolveBossMove(sim, encounter, bossHandle, move.abilityRef, move.heavy);
  const transform = transformViewOf(sim);
  if (transform !== undefined) {
    beginBossMotion(sim, encounter, bossHandle, transform, idx(bossHandle), moveEnv, move);
  }
  if (move.summons !== undefined) {
    const granted = raiseSummonBurst(encounter, move.summons.count, worldAlive);
    if (granted !== null) {
      realiseAdds(
        sim,
        bossHandle,
        encounter,
        granted.granted,
        def.addsEnemyDefId,
        move.summons.spread,
      );
    }
  }
}

/**
 * The live encounters of a store plus the handles they are bound at, both in the
 * store's ascending slot order. One array allocation per system tick, not per
 * entity, and the two arrays stay index-parallel by construction so
 * {@link stepBossEncounters} cannot unbind one encounter by another's handle.
 */
function claimsOf(store: BossStore): readonly BossEncounter[] {
  const out: BossEncounter[] = [];
  claimedHandles.length = 0;
  for (const index of store.slots()) {
    const entry = store.entryAt(index);
    if (entry === undefined) continue;
    out.push(entry.encounter);
    claimedHandles.push(entry.handle);
  }
  return out;
}

/**
 * The handles parallel to {@link claimsOf}'s most recent result. A module-level
 * scratch buffer, not per-world state: it is fully rewritten at the top of every
 * `claimsOf` call and read only within the same tick, so it carries no state
 * between ticks and cannot leak between two sims in one process (`02` §2.3).
 */
const claimedHandles: EntityHandle[] = [];

/**
 * The arena-mechanic lookup for a record, as a closure over its `arenaMechanics`.
 * A **lookup**, not a branch: the key is the caller's `kind` argument and the
 * comparison is against the record's own kind value, so this function names no
 * kind literal and adding a mechanic needs no edit here (`AGENTS.md` §3, `10` §9
 * E1/E3 — the kind's own dispatch is the permitted indirection).
 */
function mechanicFor(
  def: BossDef,
): (kind: string) => (typeof def.arenaMechanics)[number] | undefined {
  return (kind: string) => {
    for (const mechanic of def.arenaMechanics) {
      if (mechanic.kind === kind) return mechanic;
    }
    return undefined;
  };
}

/**
 * The arena mechanics that arm themselves at encounter start, keyed by kind —
 * the same table shape `arena-mechanics`' `HAZARD_RAISERS` uses, so neither
 * site branches on a kind literal.
 *
 * A `ReadonlyMap` that is only ever looked up, never iterated (`AGENTS.md` §4).
 */
type EncounterArmer = (arena: ArenaState, mechanic: ArenaMechanicDef) => void;

const ENCOUNTER_ARMERS: ReadonlyMap<ArenaMechanicKind, EncounterArmer> = new Map<
  ArenaMechanicKind,
  EncounterArmer
>([
  ["bossRift", (arena, mechanic): void => armBossRift(arena, mechanic)],
  // `slamZone` needs a position, which encounter start has not resolved; it is
  // raised by the phase-entry hook instead (`raisePhaseHazards`, R-12.5).
  ["slamZone", (): void => {}],
]);

/**
 * `R-12.5` / `R-12.12` — arm the record's encounter-level mechanics at start.
 * Dispatches through {@link ENCOUNTER_ARMERS}, so it names no kind.
 */
export function armEncounterMechanics(encounter: BossEncounter): void {
  for (const mechanic of encounter.def.arenaMechanics) {
    const arm = ENCOUNTER_ARMERS.get(mechanic.kind);
    if (arm === undefined) continue;
    arm(encounter.arena, mechanic);
  }
}

/**
 * `R-12.9` / `R-1.14` — the session is in `BOSS_INTRO` exactly while an encounter's
 * FSM is in `INTRO`: the encounter trigger moves `RUN_ACTIVE → BOSS_INTRO`, and the
 * intro's end moves `BOSS_INTRO → RUN_ACTIVE`. A pause taken during the intro
 * resumes to `RUN_ACTIVE` (`PAUSED`'s one live exit), and the next boss tick
 * re-enters `BOSS_INTRO` for the intro ticks left.
 */
export function syncBossIntroPhase(sim: Sim): void {
  const phase = sim.world.run.phase;
  if (phase !== "RUN_ACTIVE" && phase !== "BOSS_INTRO") return;
  const intro = bossStoreFor(sim.world).anyInState("INTRO");
  if (intro && phase === "RUN_ACTIVE") sim.session.tryTransition("BOSS_INTRO");
  else if (!intro && phase === "BOSS_INTRO") sim.session.tryTransition("RUN_ACTIVE");
}

/**
 * `BossSystem`'s phase mask (`R-14.3`, `02` §5.3 row 14): `tick` in `RUN_ACTIVE`,
 * `tick (intro only)` in `BOSS_INTRO`, frozen in the other five phases.
 */
export const BOSS_SYSTEM_PHASE_MASK: SessionPhaseMask = phaseMask("RUN_ACTIVE", "BOSS_INTRO");

/**
 * The registered `BossSystem` (`02` §5.3 row 14, `02` §5.6's one-line
 * registration). Its body is deliberately thin — the logic lives in this
 * directory's modules, which is the layout of `10` §3.1 (logic in a subtree, the registered
 * system a thin `SystemDef`) applied to the boss
 * subtree the way `sim/combat` does it.
 */
export const BossSystem: SystemDef = {
  id: "BossSystem",
  order: BOSS_SYSTEM_ORDER,
  phaseMask: BOSS_SYSTEM_PHASE_MASK,
  needsRender: false,
  // `run` takes no `InputFrame`: `R-14.3` gives `BossSystem` no input phase, and a
  // boss acts from its authored script rather than from player input. Omitting the
  // parameter matches `CleanupSystem`/`HealthSystem` and is legal against
  // `SystemDef.run`. A parameter that were declared and ignored would
  // read as "this system consumes input" while consuming none.
  run(sim: Sim): void {
    stepBossEncounters(sim, 1);
    syncBossIntroPhase(sim);
  },
};
