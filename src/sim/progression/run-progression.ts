/**
 * `sim/progression/run-progression` — the run-scoped progression state and the
 * `R-9.6`/`R-9.7` award path (`05` §1.1, §2.5).
 *
 * **What this holds.** `05` §1.1's run-scoped table: `xpTotal` (R-9.7), `level`
 * (R-9.6), the pending level-up count (R-9.8), the per-run applied-upgrade counts
 * (`R-10.11`'s idempotency map), the banished set (R-9.10), reroll/banish budgets
 * (R-9.10), the run's Essence ledger and the live orb list. All of it is
 * destroyed at run end; nothing here is durable.
 *
 * **Where it lives.** The landed `World` carries no progression row (`02` §2.2),
 * and `sim/bootstrap` is outside this task's write scope, so the state is held
 * per-world in a `WeakMap` (the same accessor shape `sim/abilities`'s
 * `slotsByWorld` uses) and reached through {@link progressionFor}. When a
 * `World.progression` row lands, this moves into it without changing the rule
 * functions. Raised as a concern in the task report.
 *
 * **Events.** {@link awardXp} takes an optional `emit` sink so the event contract
 * (`XpAwarded`, `LevelReached`) is exercised without a `Sim` in a unit test. The
 * registered system passes `sim.events.emit`.
 *
 * Determinism (`AGENTS.md` §4): the award loop is plain integer/float arithmetic,
 * no transcendental, no key-order iteration, no unseeded randomness. Every path
 * here is reached from the fixed-timestep update, so it allocates nothing beyond
 * the caller's own structures.
 */

import type { GameEvent } from "@/core/events";
import { PLAYER_LEVEL_CAP, XP_ORB_VALUE_TO_ESSENCE } from "./constants";
import { xpToNext } from "./xp-curve";
import { dropCountFor, orbValueAtSpawn, stepOrbMagnetAndPickup, type OrbState } from "./xp-orb";

/**
 * One upgrade's per-run applied count (`R-10.11`'s `appliedCount` map entry).
 *
 * **Declared here, not in `sim/upgrades` (task 48).** It is the shape of
 * `RunProgression.appliedCounts`, and `sim/bootstrap` now builds that row — so
 * the type must be reachable from `run-progression` without importing the
 * `sim/upgrades` barrel, which would close an `IR-8` cycle
 * (`bootstrap → run-progression → upgrades → abilities → bootstrap`).
 * `sim/upgrades/eligibility` re-exports it, so every existing consumer keeps
 * importing it from `@/sim/upgrades`.
 */
export interface AppliedUpgradeCount {
  /** The `upgradeDefId` applied (`R-10.11`). */
  readonly id: string;
  /** How many times it has been applied this run (`R-10.11`). */
  readonly count: number;
}

/** `R-9.8` — the level-up sub-FSM's state (`05` §3.1). */
export type LevelUpState = "LU_IDLE" | "LU_GRACE" | "LU_PRESENT" | "LU_APPLY" | "LU_EXIT";

/** The optional event sink {@link awardXp} publishes through (`02` §8.2). */
export type EmitEvent = (event: GameEvent) => void;

/**
 * The run's progression state (`05` §1.1's run-scoped rows). A plain mutable
 * aggregate; no method hides a rule.
 */
export interface RunProgression {
  /** `R-9.6` — the player's current level, `1..PLAYER_LEVEL_CAP`. */
  level: number;
  /** `R-9.7` — XP banked toward the next level (float; never rounded). */
  xpTotal: number;
  /** `R-9.8` — the queue depth: thresholds crossed but not yet presented. */
  pendingLevelCount: number;
  /** `R-9.8` — the level-up sub-FSM state (`05` §3.1). */
  levelUpState: LevelUpState;
  /** `R-9.8` — ticks elapsed in `LU_GRACE` (`LEVEL_UP_GRACE_TICKS`). */
  graceTicksElapsed: number;
  /** `R-10.11` — per-run applied counts keyed by `upgradeDefId`. */
  appliedCounts: AppliedUpgradeCount[];
  /** `R-9.10` — upgrade ids banished this run. */
  banished: string[];
  /** `R-9.10` — rerolls remaining this run. */
  rerollsRemaining: number;
  /** `R-9.10` — banishes remaining this run. */
  banishesRemaining: number;
  /** `R-15.4` — Essence banked this run (kill Essence, cap conversions, skips). */
  essenceEarned: number;
  /** The live XP orbs (`R-9.2`); removed on collection. */
  orbs: OrbState[];
  /** The player capsule centre, metres. Interim state — see the module doc. */
  playerX: number;
  playerY: number;
  playerZ: number;
}

/** A fresh run's progression state (`05` §1.1: level 1, nothing banked). */
export function createRunProgression(): RunProgression {
  return {
    level: 1,
    xpTotal: 0,
    pendingLevelCount: 0,
    levelUpState: "LU_IDLE",
    graceTicksElapsed: 0,
    appliedCounts: [],
    banished: [],
    rerollsRemaining: 0,
    banishesRemaining: 0,
    essenceEarned: 0,
    orbs: [],
    playerX: 0,
    playerY: 0,
    playerZ: 0,
  };
}

/**
 * `R-9.7`/`R-9.6`/`R-9.8` — award `amount` XP (`05` §2.5). At the level cap the
 * award converts to Essence at `XP_ORB_VALUE_TO_ESSENCE` and no level-up occurs
 * (R-9.6). Otherwise the XP is banked and the threshold loop runs: each crossed
 * threshold subtracts its cost, raises the level, increments the queue depth and
 * emits `LevelReached`; the excess carries forward (R-9.7). One `XpAwarded`
 * per call (`02` §8.2: one award per tick, summed by the caller).
 *
 * `emit` is optional so a unit test can exercise the rule without a sim.
 */
export function awardXp(run: RunProgression, amount: number, emit?: EmitEvent): void {
  if (run.level >= PLAYER_LEVEL_CAP) {
    // R-9.6: at the cap XP still counts, as Essence; no threshold is crossed.
    const converted = amount * XP_ORB_VALUE_TO_ESSENCE;
    run.essenceEarned += converted;
    emitXpAwarded(amount, converted, emit);
    return;
  }

  run.xpTotal += amount;
  emitXpAwarded(amount, 0, emit);

  // R-9.7/R-9.8 step 5: one tick can cross several thresholds; carry the excess.
  while (run.level < PLAYER_LEVEL_CAP && run.xpTotal >= xpToNext(run.level)) {
    run.xpTotal -= xpToNext(run.level);
    run.level += 1;
    run.pendingLevelCount += 1;
    emit?.({ kind: "LevelReached", tick: 0, level: run.level });
  }
}

/** `02` §8.2 — `XpAwarded`; `convertedToEssence` is non-zero only at the cap. */
function emitXpAwarded(
  amount: number,
  convertedToEssence: number,
  emit: EmitEvent | undefined,
): void {
  emit?.({
    kind: "XpAwarded",
    tick: 0,
    amount,
    convertedToEssence,
  });
}

/**
 * `R-9.13`/`R-18.7` — the player died while a level-up was queued or open: the
 * level-up is **discarded**. The queue is cleared, the FSM returns to `LU_IDLE`
 * and the banked XP toward an unearned level is not applied (it dies with the
 * run, R-9.7). The caller then advances the session to `RUN_RESULTS`.
 */
export function discardLevelUp(run: RunProgression): void {
  run.pendingLevelCount = 0;
  run.levelUpState = "LU_IDLE";
  run.graceTicksElapsed = 0;
}

/**
 * `R-9.1`/`R-9.3` — create `dropCount` XP orbs for a death at (`x`,`z`). Each
 * orb's value is the tier's base multiplied by the region multiplier at spawn
 * (`R-9.1`). `dropCount` defaults to 1 (`R-9.3`). The orbs are appended to the
 * run's list; the caller (the reward step, `R-5.14` step 4) is the death path.
 */
export function spawnXpOrbs(
  run: RunProgression,
  tier: string,
  regionIndex: number,
  dropCount: number | undefined,
  x: number,
  z: number,
): void {
  const value = orbValueAtSpawn(tier, regionIndex);
  const count = dropCountFor(dropCount);
  for (let i = 0; i < count; i += 1) {
    run.orbs.push({ value, magnetState: "idle", x, y: 0, z });
  }
}

/**
 * `R-9.4`/`R-9.7` — advance one tick of orb movement and collection (`05` §2.3,
 * §2.4). Each orb is visited in **ascending list index** (`R-2.11`); the magnet
 * is evaluated before the collection test (`R-9.4`); collected orbs are removed
 * and their values summed into **one** award for the tick (`05` §2.4 step 4), so
 * a multi-orb tick crosses at most the thresholds the summed XP warrants.
 */
export function stepOrbCollection(
  run: RunProgression,
  pickupRadiusPct: number,
  dt: number,
  emit?: EmitEvent,
): void {
  let collectedXp = 0;
  let write = 0;
  const orbs = run.orbs;
  for (let i = 0; i < orbs.length; i += 1) {
    const orb = orbs[i]!;
    const collected = stepOrbMagnetAndPickup(orb, run.playerX, run.playerZ, pickupRadiusPct, dt);
    if (collected) {
      collectedXp += orb.value;
    } else {
      orbs[write] = orb;
      write += 1;
    }
  }
  orbs.length = write;

  if (collectedXp > 0) awardXp(run, collectedXp, emit);
}
