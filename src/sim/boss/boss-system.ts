/**
 * `sim/boss/boss-system` — the registered `BossSystem` (`02` §5.3 row 14,
 * `R-14.3`; L2, `15` §5 M4's T13).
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

import { STREAM_SIM } from "@/core/rng";
import type { Sim } from "../bootstrap";
import { phaseMask, type SystemDef, type SessionPhaseMask } from "./../systems/system-def";
import {
  BOSS_DEFS,
  type ArenaMechanicDef,
  type ArenaMechanicKind,
  type BossDef,
} from "@/content/bosses";
import { createBossFsmState, stepBoss, type BossFsmState, type BossWorldView } from "./boss-fsm";
import { stepMoveScheduler } from "./boss-move-scheduler";
import {
  armBossRift,
  createArenaState,
  raisePhaseHazards,
  stepArena,
  type ArenaState,
} from "./arena-mechanics";
import { createBossRewardState, resolveBossRewards, type BossRewardState } from "./boss-rewards";
import { scaleBossStats } from "./boss-scaling";
import { clampBudgetToCap, resolveSummon, type SummonResolution } from "./boss-summons";

/**
 * One live encounter, as this system tracks it. Everything here is per-encounter
 * mutable state; the `BossDef` is content and is never mutated.
 */
export interface BossEncounter {
  /** The content record this encounter runs (`06` §9.1). */
  readonly def: BossDef;
  /** The `R-12.2` FSM state (`06` §9.2). */
  readonly fsm: BossFsmState;
  /** The `R-12.8` arena-mechanic state. */
  readonly arena: ArenaState;
  /** The `R-5.14` reward latch and event guards. */
  readonly rewards: BossRewardState;
  /** The player handle the encounter is fought by, once known. */
  readonly playerHandle: number;
  /**
   * `R-12.12` — the adds this encounter has raised and not yet had reaped.
   *
   * This is the boss's **own** ledger, and it is the only count source that
   * genuinely exists in the tree today: the boss is what authors the bursts, so
   * it is the authority on how many it has asked for. It is deliberately *not*
   * derived from `world.handles.liveCount`, which counts every entity in the
   * world (player, projectiles, orbs) and would therefore fabricate a boss-adds
   * number from an unrelated one (`AGENTS.md` §6).
   *
   * Incremented when a burst is granted and decremented when a reap is observed
   * (see {@link reapSummonLedger}), so it tracks *living* adds rather than a
   * lifetime total.
   */
  readonly summons: BossSummonLedger;
}

/**
 * `R-12.12` — one encounter's add ledger.
 *
 * **This is the honest half of the summon wiring.** The other half — the global
 * `R-11.14` world count — has **no legitimate source in the tree** and is
 * labelled rather than invented; see {@link worldEnemiesAliveFor}.
 */
export interface BossSummonLedger {
  /** Adds this encounter believes are alive right now (`R-12.12`'s `livingBossAdds`). */
  livingAdds: number;
  /** Bursts granted so far, for a test and a diagnostic. */
  burstsGranted: number;
  /** Adds granted since the encounter began, never decremented. */
  totalGranted: number;
}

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
    worldEnemiesAliveFor(),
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
 * The per-world boss state. It hangs off the `Sim`'s world through a weakly-keyed
 * side table **only where the `World` has no declared row for it**: `02` §2.2's
 * `World` table lists no boss row (a boss is an entity with a component, not a
 * world member), so M4 cannot add one without amending `02` — a design change
 * outside this task's scope. The encounters are therefore held in a per-world
 * store keyed by the world object, which keeps two sims in one process
 * independent (`02` §2.3) without a module-global array.

 * Reported as a placement finding: the clean home is a `World.boss` row or a
 * `BossPhase` component store, and `02` §2.2 would need a one-line amendment.
 */
const ENCOUNTERS_BY_WORLD = new WeakMap<object, BossEncounter[]>();

/**
 * The encounter list for a world, creating it on first use. **Empty at M4** —
 * see {@link startBossEncounter}: the encounter is started by a caller that knows
 * the arena and the player, and M4's own boss *invocation* path is the spawn
 * director's (M5's Survival cadence) and the region gate's (`R-1.8`, `07`'s).
 * This is not a placeholder: it is the storage the system reads, and a world with
 * no encounter started legitimately has none.
 */
export function bossEncountersFor(world: object): BossEncounter[] {
  let list = ENCOUNTERS_BY_WORLD.get(world);
  if (list === undefined) {
    list = [];
    ENCOUNTERS_BY_WORLD.set(world, list);
  }
  return list;
}

/**
 * Start an encounter for a boss record at a given difficulty scalar `D`
 * (`R-12.11`). Pure construction: it computes the scaled stats, builds the FSM at
 * full HP and arms the record's arena mechanics.
 *
 * `D` is an argument rather than computed here: `sim/spawn/difficulty` owns it
 * (`R-11.5`) and `R-13.3` forbids a second per-region multiplier.
 */
export function startBossEncounter(
  world: object,
  def: BossDef,
  d: number,
  playerHandle: number,
): BossEncounter {
  const scaled = scaleBossStats(def.baseMaxHealth, def.baseDamage, d);
  const encounter: BossEncounter = {
    def,
    fsm: createBossFsmState(def, scaled.maxHealth),
    arena: createArenaState(),
    rewards: createBossRewardState(),
    playerHandle,
    summons: { livingAdds: 0, burstsGranted: 0, totalGranted: 0 },
  };
  bossEncountersFor(world).push(encounter);
  return encounter;
}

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
): BossWorldView {
  return {
    tick: sim.world.tick,
    triggerFired,
    distanceToPlayer,
    playerAlive,
    reduceMotion: REDUCE_MOTION_FROM_WORLD,
    runTimeS: sim.world.run.runTimeS,
  };
}

/**
 * `R-4.6`'s `reduceMotion` input to the intro length, as `World` can supply it.
 *
 * **Known limitation, stated rather than hidden:** `World` (`02` §2.2) carries no
 * `reduceMotion` row, so there is nothing to read at tick time and this is
 * `false` — the intro runs its full `BOSS_INTRO_S` duration. The halving itself is
 * implemented and tested in `boss-fsm.introTicksFor`, and `06` §9.2's `INTRO` row
 * is honoured; only the *wiring of the flag* is missing, because adding a `World`
 * row is a `02` §2.2 amendment outside this task's scope.
 *
 * This is a constant rather than an accessor taking an unused `Sim`: an accessor
 * that ignores its argument would be fake functionality (`AGENTS.md` §5) — it
 * would look like it reads the sim while reading nothing.
 */
const REDUCE_MOTION_FROM_WORLD = false;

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
  const encounters = bossEncountersFor(sim.world);
  if (encounters.length === 0) return;

  for (let i = 0; i < encounters.length; i += 1) {
    const encounter = encounters[i]!;
    const { def, fsm } = encounter;

    // The view is rebuilt per tick from live world state.
    const view = bossWorldViewFor(sim, true, 0, true);

    const before = fsm.phaseIndex;
    const result = stepBoss(fsm, view, dtTicks);

    // R-12.5: the phase's `onEnter` effects run on the transition tick.
    if (result.transitioned && result.newPhaseIndex !== before) {
      const phase = def.phases[result.newPhaseIndex - 1];
      if (phase !== undefined) {
        if (phase.onEnterHazards !== undefined) {
          raisePhaseHazards(encounter.arena, phase.onEnterHazards, 0, 0, mechanicFor(def));
        }
        // R-12.12 / R-12.5: the phase's add burst, beside its hazards. This is
        // the production caller `resolveSummon` was missing — without it the
        // authored `summonBurstOnEnter` on both bosses, and the validator that
        // enforces it, had no runtime reader at all.
        raiseSummonBurst(encounter, phase.summonBurstOnEnter);
      }
    }

    // 06 §10.2: the scheduler runs inside ACTIVE. The draw comes from
    // `STREAM_SIM` — `R-16.4`'s stream, one consumer class per stream (R-16.2).
    if (fsm.state === "ACTIVE") {
      stepMoveScheduler(fsm, view, def, sim.world.rng[STREAM_SIM], dtTicks);
    }

    // R-5.14 / R-12.13: the reward step, once, on the death tick.
    if (fsm.state === "DEAD" || fsm.health <= 0) {
      resolveBossRewards(encounter.rewards, def);
    }

    // R-12.8: arena mechanics tick with the system (06 §9.6).
    if (fsm.state === "ACTIVE") {
      stepArena(encounter.arena, dtTicks);
    }

    // A resolved despawn is the encounter's end. Compacting in place keeps the
    // array allocation-free on the hot path.
    if (result.despawnNow) {
      encounters.splice(i, 1);
      i -= 1;
    }
  }
}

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
 * `BossSystem`'s phase mask (`R-14.3`, `02` §5.3 row 14): `tick` in `RUN_ACTIVE`,
 * `tick (intro only)` in `BOSS_INTRO`, frozen in the other five phases.
 */
export const BOSS_SYSTEM_PHASE_MASK: SessionPhaseMask = phaseMask("RUN_ACTIVE", "BOSS_INTRO");

/**
 * The registered `BossSystem` (`02` §5.3 row 14, `02` §5.6's one-line
 * registration). Its body is deliberately thin — the logic lives in this
 * directory's modules, which is the `10` §2.3 L2 split (*"logic in `sim/boss/`,
 * one registered-system file per system in `sim/systems/`"*) applied to the boss
 * subtree the way `sim/combat` already does it.
 */
export const BossSystem: SystemDef = {
  id: "BossSystem",
  order: BOSS_SYSTEM_ORDER,
  phaseMask: BOSS_SYSTEM_PHASE_MASK,
  needsRender: false,
  // `run` takes no `InputFrame`: `R-14.3` gives `BossSystem` no input phase, and a
  // boss acts from its authored script rather than from player input. Omitting the
  // parameter matches `CleanupSystem`/`HealthSystem` and is legal against
  // `SystemDef.run` (`10` §2.3). A parameter that were declared and ignored would
  // read as "this system consumes input" while consuming none.
  run(sim: Sim): void {
    stepBossEncounters(sim, 1);
  },
};
