/**
 * `sim/progression/run-progression` — the run-scoped progression state and the
 * `R-9.6`/`R-9.7` award path (`05` §1.1, §2.5).
 *
 * **What this holds.** `05` §1.1's run-scoped table: `xpTotal` (R-9.7), `level`
 * (R-9.6), the pending level-up count (R-9.8), the per-run applied-upgrade counts
 * (`R-10.11`'s idempotency map), the banished set (R-9.10), reroll/banish budgets
 * (R-9.10), the run's Essence ledger, the live orb list and its pool. All of it is
 * destroyed at run end; nothing here is durable.
 *
 * **Where it lives.** The run's progression is the `world.progression` row
 * (`02` §2.2), read through {@link progressionFor}. There is no per-world
 * `WeakMap` side-channel here or in `sim/abilities`' slot layout.
 *
 * **Events.** {@link awardXp} takes an optional `emit` sink so the event contract
 * (`XpAwarded`, `LevelReached`) is exercised without a `Sim` in a unit test. The
 * registered system passes `sim.events.emit`.
 *
 * Determinism (`AGENTS.md` §4): the award loop is plain integer/float arithmetic,
 * no transcendental, no key-order iteration, no unseeded randomness. Every path
 * here is reached from the fixed-timestep update. Orbs are slots of the run's
 * {@link OrbPool}, taken on spawn and released on collection, so the orb path
 * allocates no objects.
 */

import type { BuildEntry } from "@/content/gear";
import type { BuildTuning } from "@/content/skill-trees";
import { CATEGORY_TAKES_ACTIVE_SLOT, type EnemyTier } from "@/core/content-enums";
import type { ChoiceCandidate, GameEvent } from "@/core/events";
import type { StatModifier } from "@/sim/combat";
import type { SolidSet } from "@/sim/world";
import { SLOTS_ACTIVE_MAX } from "@/content/abilities";
import { UPGRADE_DEFS, upgradesById, type UpgradeDef } from "@/content/upgrades";
import { replaceTargetValid, type AbilitySlots } from "@/sim/abilities/slots";
import { PLAYER_LEVEL_CAP, XP_ORB_VALUE_TO_ESSENCE } from "./constants";
import { Pool, POOL_CAPACITIES } from "@/sim/ecs/pools";
import { xpToNext } from "./xp-curve";
import { NO_CHALLENGE, type ResolvedChallenge } from "@/content/challenges";
import { bankEssence, createEssenceLedger, type EssenceBankedAt } from "./essence-ledger";
import {
  createOrb,
  dropCountFor,
  orbValueAtSpawn,
  resetOrb,
  stepOrbFlee,
  stepOrbMagnetAndPickup,
  type OrbFleeBounds,
  type OrbState,
} from "./xp-orb";

/**
 * One upgrade's per-run applied count (`R-10.11`'s `appliedCount` map entry).
 *
 * **Declared here, not in `sim/upgrades`.** It is the shape of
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

/**
 * The outcome of one level-up, as the `R-9.8` FSM's required `applySelection`
 * seam (`level-up.ts`) sees it (`R-9.8`, `R-9.10`, `R-9.13`):
 *
 * - `apply` — a candidate was selected; `R-10.11`'s `applyUpgrade` runs.
 * - `skip` — `R-9.10`'s skip; the level is consumed with no upgrade (the Essence
 *   award itself is a later milestone).
 * - `discard` — `R-9.13`: death ended the level-up before a selection.
 *
 * Declared here (not in `level-up.ts`) with `RunProgression` because it is the
 * shape of {@link RunProgression.pendingLevelUpSelection}, following the
 * `AppliedUpgradeCount` precedent: the state module declares it, so the FSM
 * imports it downward and there is no cycle.
 */
export type LevelUpSelection =
  | {
      readonly kind: "apply";
      readonly upgradeDefId: string;
      /**
       * `R-10.9` (D-568) — the active slot a `NewAbility` replaces while every active slot is
       * full, `1..SLOTS_ACTIVE_MAX-1`. Absent on every other apply.
       */
      readonly replaceSlot?: number;
    }
  | { readonly kind: "skip" }
  | { readonly kind: "discard" };

/**
 * The run's XP-orb storage (`13` §5.5 "Orb", `R-18.17`): a fixed-capacity pool of
 * reusable {@link OrbState} objects, so spawning an orb allocates nothing on the
 * tick path (`AGENTS.md` §4).
 *
 * It is storage, not state: every live orb is listed in `RunProgression.orbs`,
 * which the `R-16.5` hash folds field by field, and the spawn path writes every
 * field of the slot it takes. Which free slot is handed out therefore changes no
 * outcome.
 */
export interface OrbPool {
  readonly pool: Pool<OrbState>;
  /** `R-18.17` — orbs not spawned because the pool was exhausted. */
  droppedAtCapacity: number;
}

/**
 * Build a run's orb pool at `13` §5.5's capacity (`POOL_CAPACITIES.orb`). Called
 * once per run; every slot is allocated here.
 */
export function createOrbPool(capacity: number = POOL_CAPACITIES.orb): OrbPool {
  return {
    pool: new Pool<OrbState>({ capacity, create: createOrb, reset: resetOrb }),
    droppedAtCapacity: 0,
  };
}

/** The optional event sink {@link awardXp} publishes through (`02` §8.2). */
export type EmitEvent = (event: GameEvent) => void;

/**
 * A co-op player's body (D-672): the fields of the solo player's mirror (`playerX/Y/Z`,
 * `playerVel*`, `playerGrounded`), so the one kinematic controller steps it unchanged, plus the
 * entity handle of its `Player`/`Health` rows (0 until bootstrap allocates it).
 */
export interface CoPlayerPosition {
  playerX: number;
  playerY: number;
  playerZ: number;
  playerVelX: number;
  playerVelY: number;
  playerVelZ: number;
  playerGrounded: boolean;
  handle: number;
}

/**
 * The run's progression state (`05` §1.1's run-scoped rows). A plain mutable
 * aggregate; no method hides a rule.
 */
export interface RunProgression {
  /**
   * `R-1.17` — the run's frozen Challenge effects, set once by `createRunProgression` from
   * `RunConfig.challengeId` and never written after. Hashed (`R-16.5`) only when a challenge is
   * active, so a run with none keeps its hash.
   */
  readonly challenge: ResolvedChallenge;
  /**
   * `R-22.8` — the run's frozen permanent build, set once at run start from `RunConfig.buildEntries`
   * and never written after. Hashed (`R-16.5`) only when non-empty.
   */
  buildEntries: readonly BuildEntry[];
  /**
   * `R-22.7`, `R-22.8` — the run's frozen heartwood ids (ascending), set once at run start from
   * `RunConfig.heartwoods` and never written after. Hashed (`R-16.5`) only when non-empty.
   */
  heartwoods: readonly string[];
  /**
   * `R-22.19` — the run's frozen tree tunings, set once at run start from `RunConfig.buildTunings`
   * and never written after. Hashed (`R-16.5`) only when non-empty.
   */
  tunings: readonly BuildTuning[];
  /**
   * `R-22.17` — the signature upgrade ids the first XP level-up offer places first, set once at
   * run start from `RunConfig.guaranteedOffers`. Hashed (`R-16.5`) only when non-empty.
   */
  guaranteedOffers: readonly string[];
  /** `R-22.17` — true once the first XP level-up screen has been generated (the guarantee is spent). */
  guaranteeSpent: boolean;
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
  /**
   * `R-9.8` — the selection delivered to the open `LU_PRESENT` overlay, read by
   * the FSM at `LU_APPLY` and cleared there. This is the explicit, named
   * selection source (`deliverLevelUpSelection`); no input path reaches the FSM
   * yet, so the seam is written by a caller (a test, or a later milestone's L3
   * input service) rather than fabricated here.
   */
  pendingLevelUpSelection: LevelUpSelection | null;
  /**
   * `R-9.9` — the offer screen open in `LU_PRESENT`: the candidates the generator
   * returned, in drawn order, equal to the `LevelUpOffered` event's. Empty
   * outside `LU_PRESENT`. Written by {@link retainOffer}, cleared by
   * {@link clearOffer} when a selection is delivered or the level-up is
   * discarded; the UI projection copies it.
   */
  openOffer: ChoiceCandidate[];
  /**
   * `R-19.10` — the trigger of the offer in {@link openOffer}: `"level"` for an XP
   * level-up, `"round"` for a round-end choice. Set with the offer by
   * {@link retainOffer}, reset to `"level"` by {@link clearOffer}; the UI projection's
   * `choice.source` copies it.
   */
  openOfferSource: "level" | "round";
  /** `R-10.11` — per-run applied counts keyed by `upgradeDefId`. */
  appliedCounts: AppliedUpgradeCount[];
  /**
   * `R-10.11` — the selection ids already applied this run (the idempotence
   * guard's key; `sim/upgrades/apply`'s `appliedSelections`).
   */
  appliedSelections: number[];
  /**
   * `R-10.11`/`R-10.7` — the run's in-run stat modifiers in application order,
   * the input `recomputeStatBlock` (`03` §4) folds. Persisted on the run so two
   * applications accumulate rather than each starting from an empty list.
   */
  modifiers: StatModifier[];
  /** `R-16.4` — the next monotonic modifier id (`03` §4 fold order). */
  nextModifierId: number;
  /** `R-9.10` — upgrade ids banished this run. */
  banished: string[];
  /** `R-9.10` — rerolls remaining this run. */
  rerollsRemaining: number;
  /** `R-9.10` — banishes remaining this run. */
  banishesRemaining: number;
  /** `R-15.4` — Essence banked this run (kill Essence, cap conversions, skips). */
  essenceEarned: number;
  /** `R-15.4` — `essenceEarned` split by source, one slot per `ESSENCE_SOURCES` (`essence-ledger`). */
  essenceLedger: number[];
  /** `R-15.4` — set once the run-end awards are banked; freezes the ledger. */
  essenceSettled: boolean;
  /**
   * `R-1.21` — the fraction of a gold unit a challenge's reward multiplier has earned but not
   * yet paid; each gold drop pays the whole part of `amount × rewardMult` plus this and keeps
   * the rest. Stays 0 when `rewardMult` is 1. Starts at 0 every run.
   */
  goldRewardRemainder: number;
  /** The live XP orbs (`R-9.2`); removed on collection. */
  orbs: OrbState[];
  /** The reusable storage `orbs` draws from; not gameplay state ({@link OrbPool}). */
  readonly orbPool: OrbPool;
  /** The player capsule centre, metres. Interim state — see the module doc. */
  playerX: number;
  playerY: number;
  playerZ: number;
  /**
   * Co-op (D-672): the capsule centres of players `1..N-1`, in player-index order. Player 0 is
   * the `playerX/Y/Z` mirror above, so a solo run has none and keeps its hash (hashed only when
   * non-empty). Filled at run start from `RunConfig.playerCount`; see `sim/player/roster`.
   */
  coPlayers: CoPlayerPosition[];
  /**
   * Co-op (D-672): per player, `-1` while up and the revive progress in ticks while downed; empty
   * for a solo run (hashed only when non-empty). Index 0 is the lead player.
   */
  coDown: number[];
  /**
   * The player's horizontal velocity carried across ticks, m/s (`R-3.2`'s
   * `v' = moveTowards(v, vTarget, rate × dt)` needs the previous `v`). Written
   * only by `PlayerMovementSystem`. Per-run state lives on the world, never at
   * module scope, so two sims in one process share nothing (`02` §2.3).
   */
  playerVelX: number;
  playerVelZ: number;
  /**
   * The player's vertical velocity, m/s (`R-3.5`, `R-3.6`): positive up, carried
   * across ticks and written only by the kinematic controller. Zero while
   * grounded.
   */
  playerVelY: number;
  /**
   * Whether the player's capsule bottom rests on a surface (`R-2.5`); the
   * controller's ground-detection result, read by jump and coyote logic.
   */
  playerGrounded: boolean;
  /**
   * `R-9.1` — enemy kills this run per tier, counted on the reward path when a
   * kill's rewards are granted (`recordKill`). All nine tiers are present and
   * zero-filled, so a read never meets a missing key. Reset by construction: a
   * new run builds a new row. Feeds `RunResult.killsByTier`; no sim decision
   * reads it.
   */
  killsByTier: Record<EnemyTier, number>;
  /** `R-12.13` — bosses defeated this run (`recordBossDefeated`); feeds `RunResult.bossesDefeated`. */
  bossesDefeated: number;
  /** Σ `DamageDealt.amount` against enemies this run (`R-6.12`); feeds `RunResult.damageDealt`. */
  damageDealt: number;
  /** Σ `DamageDealt.amount` against the player this run (`R-6.12`); feeds `RunResult.damageTaken`. */
  damageTaken: number;
}

/** A zero-filled `R-9.1` per-tier tally: every tier present, none counted. */
function createKillTally(): Record<EnemyTier, number> {
  return {
    basic: 0,
    fast: 0,
    tank: 0,
    ranged: 0,
    explosive: 0,
    elite: 0,
    miniboss: 0,
    guardian: 0,
    finalboss: 0,
  };
}

/** `R-9.1` — count one kill of `tier` on the run. Allocates nothing. */
export function recordKill(run: RunProgression, tier: EnemyTier): void {
  run.killsByTier[tier] += 1;
}

/** `R-12.13` — count one boss defeat on the run. Allocates nothing. */
export function recordBossDefeated(run: RunProgression): void {
  run.bossesDefeated += 1;
}

/** A fresh run's progression state (`05` §1.1: level 1, nothing banked). */
export function createRunProgression(challenge: ResolvedChallenge = NO_CHALLENGE): RunProgression {
  return {
    challenge,
    buildEntries: [],
    heartwoods: [],
    tunings: [],
    guaranteedOffers: [],
    guaranteeSpent: false,
    level: 1,
    xpTotal: 0,
    pendingLevelCount: 0,
    levelUpState: "LU_IDLE",
    graceTicksElapsed: 0,
    pendingLevelUpSelection: null,
    openOffer: [],
    openOfferSource: "level",
    appliedCounts: [],
    appliedSelections: [],
    modifiers: [],
    nextModifierId: 1,
    banished: [],
    rerollsRemaining: 0,
    banishesRemaining: 0,
    essenceEarned: 0,
    essenceLedger: createEssenceLedger(),
    essenceSettled: false,
    goldRewardRemainder: 0,
    orbs: [],
    orbPool: createOrbPool(),
    playerX: 0,
    playerY: 0,
    playerZ: 0,
    coPlayers: [],
    coDown: [],
    playerVelX: 0,
    playerVelZ: 0,
    playerVelY: 0,
    playerGrounded: true,
    killsByTier: createKillTally(),
    bossesDefeated: 0,
    damageDealt: 0,
    damageTaken: 0,
  };
}

/**
 * `R-1.10` / `R-13.7` — the region clear's forced level-up: one more choice in the
 * `R-9.8` queue, with no XP and no level gained (`05` §3.2's second entry).
 */
export function forceLevelUp(run: RunProgression): void {
  run.pendingLevelCount += 1;
}

/**
 * `R-9.7`/`R-9.6`/`R-9.8` — award `amount` XP (`05` §2.5). At the level cap the
 * award converts to Essence at `XP_ORB_VALUE_TO_ESSENCE` and no level-up occurs
 * (R-9.6). Otherwise the XP is banked and the threshold loop runs: each crossed
 * threshold subtracts its cost, raises the level, increments the queue depth and
 * emits `LevelReached`; the excess carries forward (R-9.7). An award that raises
 * the level *to* the cap converts its remaining excess to Essence at the cap
 * rate (R-9.6) rather than banking it. One `XpAwarded` per call (`02` §8.2: one
 * award per tick, summed by the caller), carrying the converted amount.
 *
 * `emit` is optional so a unit test can exercise the rule without a sim.
 */
export function awardXp(run: RunProgression, amount: number, emit?: EmitEvent): void {
  if (run.level >= PLAYER_LEVEL_CAP) {
    // R-9.6: at the cap XP still counts, as Essence; no threshold is crossed.
    const converted = amount * XP_ORB_VALUE_TO_ESSENCE;
    bankEssence(run, "xpCap", converted, essenceAt(run, emit));
    emitXpAwarded(amount, converted, emit);
    return;
  }

  run.xpTotal += amount;

  // R-9.7/R-9.8 step 5: one tick can cross several thresholds; carry the excess.
  while (run.level < PLAYER_LEVEL_CAP && run.xpTotal >= xpToNext(run.level)) {
    run.xpTotal -= xpToNext(run.level);
    run.level += 1;
    run.pendingLevelCount += 1;
    emit?.({ kind: "LevelReached", tick: 0, level: run.level });
  }

  // R-9.6/R-9.7: an award that raised the level *to* the cap leaves an excess
  // the loop above can no longer consume. At the cap XP is not banked — it is
  // collected as Essence (R-9.6) and never lost (R-9.7).
  let converted = 0;
  if (run.level >= PLAYER_LEVEL_CAP && run.xpTotal > 0) {
    converted = run.xpTotal * XP_ORB_VALUE_TO_ESSENCE;
    bankEssence(run, "xpCap", converted, essenceAt(run, emit));
    run.xpTotal = 0;
  }

  // R-9.8/`02` §8.2: exactly one `XpAwarded` per call, the conversion reported
  // on it (`convertedToEssence` is non-zero only at the cap).
  emitXpAwarded(amount, converted, emit);
}

/** Where an XP-cap conversion is announced: the player's position, or nowhere without a sink. */
function essenceAt(run: RunProgression, emit: EmitEvent | undefined): EssenceBankedAt | undefined {
  if (emit === undefined) return undefined;
  return { emit, tick: 0, x: run.playerX, z: run.playerZ };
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
 *
 * The caller is `LevelUpSystem`'s `discard` outcome (`sim/systems/level-up-system`),
 * which the level-up FSM reaches when the session phase is `RUN_RESULTS`
 * (`sim/session/run-termination` performs that transition on the player's death).
 */
export function discardLevelUp(run: RunProgression): void {
  clearOffer(run);
  run.pendingLevelCount = 0;
  run.levelUpState = "LU_IDLE";
  run.graceTicksElapsed = 0;
  run.pendingLevelUpSelection = null;
}

/**
 * `R-9.9` — keep a copy of the offer just generated as the run's open offer. The
 * candidates are copied into `run.openOffer` (a fresh object per candidate: the
 * event payload the caller emitted is a different array and stays untouched).
 */
export function retainOffer(
  run: RunProgression,
  candidates: readonly ChoiceCandidate[],
  source: "level" | "round" = "level",
): void {
  run.openOfferSource = source;
  const open = run.openOffer;
  open.length = 0;
  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i]!;
    open.push({
      upgradeDefId: candidate.upgradeDefId,
      rarity: candidate.rarity,
      drawnIndex: candidate.drawnIndex,
    });
  }
}

/** `R-9.9` — close the open offer (a selection was delivered, or the level-up was discarded). */
export function clearOffer(run: RunProgression): void {
  run.openOffer.length = 0;
  run.openOfferSource = "level";
}

const UPGRADE_BY_ID: ReadonlyMap<string, UpgradeDef> = upgradesById(UPGRADE_DEFS);

/**
 * `R-10.9` (D-568) — whether `selection`'s replace target is legal. A `replaceSlot` must be an
 * integer in `1..SLOTS_ACTIVE_MAX-1` (slot 0 is the basic attack, `R-5.1`). Given the run's
 * `slots`, a `NewAbility` apply while every active slot is full must name an occupied slot, and
 * any other apply must name none. With `slots` null (the run has none yet) only the range is checked.
 */
export function selectionTargetValid(
  selection: LevelUpSelection,
  slots: AbilitySlots | null,
): boolean {
  if (!("upgradeDefId" in selection)) return true;
  const target = selection.replaceSlot;
  if (slots === null) {
    return (
      target === undefined || (Number.isInteger(target) && target >= 1 && target < SLOTS_ACTIVE_MAX)
    );
  }
  const def = UPGRADE_BY_ID.get(selection.upgradeDefId);
  return replaceTargetValid(
    slots,
    def !== undefined && CATEGORY_TAKES_ACTIVE_SLOT[def.category],
    target,
  );
}

/**
 * `R-9.8`/`05` §3.2 — deliver the player's selection to the open level-up
 * overlay: `LU_PRESENT --candidate selected--> LU_APPLY`. This is the explicit,
 * named selection source the FSM's `applySelection` seam reads at `LU_APPLY`.
 * It is a no-op unless the FSM is in `LU_PRESENT`, so a stray call
 * cannot reopen or re-apply a level-up. It is also a no-op when the replace
 * target fails {@link selectionTargetValid} (`R-10.9`, D-568): the offer stays
 * open and no level is consumed. An `apply` must carry the run's `slots` (`null`
 * only while the run has none, when no slot can be full), so the full-slot check
 * always runs before a level is consumed.
 *
 * **No input path reaches this yet.** The L3 input service and `R-9.10`'s
 * reroll/banish/skip are later milestones; until one lands, this function *is*
 * the seam — the projection/UI (or a test) calls it with the chosen candidate.
 * It is deliberately not an input system (`R-9.8` and `05` §3.4 own the
 * contract; the UI never mutates sim state directly).
 */
export function deliverLevelUpSelection(
  run: RunProgression,
  selection: Exclude<LevelUpSelection, { kind: "apply" }>,
): void;
export function deliverLevelUpSelection(
  run: RunProgression,
  selection: LevelUpSelection,
  slots: AbilitySlots | null,
): void;
export function deliverLevelUpSelection(
  run: RunProgression,
  selection: LevelUpSelection,
  slots: AbilitySlots | null = null,
): void {
  if (run.levelUpState !== "LU_PRESENT") return;
  if (!selectionTargetValid(selection, slots)) return;
  clearOffer(run);
  run.pendingLevelUpSelection = selection;
  // 05 §3.2: the selection moves LU_PRESENT -> LU_APPLY; the effect applies at
  // the start of the next tick's LU_APPLY step.
  run.levelUpState = "LU_APPLY";
}

/**
 * `R-9.1`/`R-9.3` — create `dropCount` XP orbs for a death at (`x`,`z`). Each
 * orb's value is the tier's base multiplied by the region multiplier at spawn
 * (`R-9.1`). `dropCount` defaults to 1 (`R-9.3`). The caller is the reward step
 * (`R-5.14` step 4).
 *
 * Each orb is a slot taken from `run.orbPool` and written field by field, so no
 * orb object is allocated. An exhausted pool drops the remaining orbs and counts
 * them (`R-18.17`). `run.orbs` is reused and never longer than the pool, so it
 * stops growing once it has reached its largest live count.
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
  const orbPool = run.orbPool;
  for (let i = 0; i < count; i += 1) {
    const orb = orbPool.pool.acquire();
    if (orb === null) {
      orbPool.droppedAtCapacity += count - i;
      return;
    }
    orb.value = value;
    orb.healAmount = 0;
    orb.magnetState = "idle";
    orb.x = x;
    orb.y = 0;
    orb.z = z;
    run.orbs.push(orb);
  }
}

/**
 * `R-9.3`/`R-19.7` — create one heal globe at (`x`,`z`) that restores `healAmount` HP
 * on collection. It is a slot of the orb pool with `value` 0, so it counts against
 * the pool's capacity and an exhausted pool drops it (`R-18.17`).
 */
export function spawnHealGlobe(
  run: RunProgression,
  healAmount: number,
  x: number,
  z: number,
): void {
  const orbPool = run.orbPool;
  const orb = orbPool.pool.acquire();
  if (orb === null) {
    orbPool.droppedAtCapacity += 1;
    return;
  }
  orb.value = 0;
  orb.healAmount = healAmount;
  orb.magnetState = "idle";
  orb.x = x;
  orb.y = 0;
  orb.z = z;
  run.orbs.push(orb);
}

/**
 * `R-9.4`/`R-9.7` — advance one tick of orb movement and collection (`05` §2.3,
 * §2.4). Each orb is visited in **ascending list index** (`R-2.11`); the magnet
 * is evaluated before the collection test (`R-9.4`); collected orbs are removed
 * and their values summed into **one** award for the tick (`05` §2.4 step 4), so
 * a multi-orb tick crosses at most the thresholds the summed XP warrants.
 *
 * Returns the HP the tick's collected heal globes restore (`R-9.3`), summed, for the
 * caller to apply through `healPlayer` (`R-7.10`); `0` when none was collected.
 *
 * Under Shy Gems (`R-1.19`) each orb flees inside `fleeArena` past `fleeSolids` instead; a
 * caller that passes no arena keeps the magnet.
 */
export function stepOrbCollection(
  run: RunProgression,
  pickupRadiusPct: number,
  dt: number,
  emit?: EmitEvent,
  fleeArena?: OrbFleeBounds,
  fleeSolids?: SolidSet,
): number {
  let collectedXp = 0;
  let collectedHeal = 0;
  let write = 0;
  const orbs = run.orbs;
  for (let i = 0; i < orbs.length; i += 1) {
    const orb = orbs[i]!;
    // D-672: an orb is drawn to, and collected by, the nearest player (XP is shared by the team).
    let px = run.playerX;
    let pz = run.playerZ;
    if (run.coPlayers.length > 0) {
      let best = (px - orb.x) * (px - orb.x) + (pz - orb.z) * (pz - orb.z);
      for (let k = 0; k < run.coPlayers.length; k += 1) {
        const co = run.coPlayers[k]!;
        const d =
          (co.playerX - orb.x) * (co.playerX - orb.x) + (co.playerZ - orb.z) * (co.playerZ - orb.z);
        if (d < best) {
          best = d;
          px = co.playerX;
          pz = co.playerZ;
        }
      }
    }
    // R-1.19: under Shy Gems an orb flees inside the arena instead of being pulled; a vacuumed
    // orb (R-23.30) ignores the flee and flies to the player.
    const collected =
      fleeArena !== undefined && run.challenge.orbFleeSpeedMps > 0 && orb.magnetState !== "vacuumed"
        ? stepOrbFlee(
            orb,
            px,
            pz,
            pickupRadiusPct,
            dt,
            run.challenge.orbFleeSpeedMps,
            run.challenge.orbFleeRadiusMult,
            fleeArena,
            fleeSolids ?? null,
          )
        : stepOrbMagnetAndPickup(orb, px, pz, pickupRadiusPct, dt);
    if (collected) {
      collectedXp += orb.value;
      collectedHeal += orb.healAmount ?? 0;
      run.orbPool.pool.release(orb);
    } else {
      orbs[write] = orb;
      write += 1;
    }
  }
  orbs.length = write;

  if (collectedXp > 0) awardXp(run, collectedXp, emit);
  return collectedHeal;
}
