/**
 * `sim/boss/boss-encounter` — the boss encounter's **shared type and manifest
 * surface**, split out of `boss-system` to break an import cycle.
 *
 * **Why this file exists (`AGENTS.md` §3, `10` §5 IR-8).** The boss FSM state
 * lives in a real `Boss` component store so the `R-16.5` fold could read
 * it. `boss-store` must therefore read the encounter's shape — `BossEncounter`
 * and the `BOSS_ROW_FIELDS` manifest — and `boss-system` must construct the
 * store. Written the obvious way that is a **mutual import**:
 *
 * ```
 * sim/bootstrap.ts → sim/combat/index.ts → component-stores.ts
 *   → boss-store.ts → boss-system.ts → sim/bootstrap.ts        ← IR-8 cycle
 * ```
 *
 * IR-8 forbids the cycle and `10` §5 makes the graph acyclic *by construction*,
 * so the fix is at the **boundary**, not at the call sites (`AGENTS.md` §3: *"if a
 * change forces edits scattered across unrelated modules, the boundary is wrong —
 * fix the boundary, not the call sites"*). The shared surface — the encounter
 * record and the row manifest — moves **down** into this module, which both
 * `boss-store` and `boss-system` import. The dependency edge becomes:
 *
 * ```
 * boss-system.ts ─┐
 *                  ├─→ boss-encounter.ts → (content/bosses, boss-fsm,
 * boss-store.ts  ─┘                        boss-rewards, boss-scaling)
 * ```
 *
 * and the cycle is gone. Nothing about the encounter's *behaviour* moves — only
 * the declarations both sides already agreed on.
 *
 * **The type-ownership rule (`AGENTS.md` §3).** Types shared across a boundary are
 * declared at or below the lowest layer that produces them. `BossEncounter` is
 * produced by `sim/boss` and consumed by `sim/boss` and `sim/hash`'s fold, so it
 * lives here, below both, and each importer reads it **downward** through
 * `sim/boss/index.ts`.
 */

import type { BossDef } from "@/content/bosses";
import type { BossFsmState } from "./boss-fsm";
import type { ArenaState } from "./arena-mechanics";
import type { BossRewardState } from "./boss-rewards";

/**
 * One live boss encounter — the state a boss fight *is*, for the whole of its
 * life (`06` §9, `R-12.2`).
 *
 * **This record is the `Boss` store's row source.** `02` §4.4 declares a `Boss`
 * component store (AoS, *"accessed by handle never swept"*) and `02` §7.4.1 marks
 * it `=hashed`; `BOSS_ROW_FIELDS` below names exactly which of these members the
 * `R-16.5` fold reads. A module-level `WeakMap` would be unreachable from the
 * `World` hash, so the fold would cover none of this.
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
   * The `R-11.5` difficulty scalar `D` the encounter started at (`R-12.11`). Held so
   * the boss's own damage and its adds scale from the one value; it is recoverable
   * from the hashed `maxHealth`, so it needs no row of its own.
   */
  readonly difficulty: number;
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
   * Incremented when a burst is granted and decremented when a reap is observed,
   * so it tracks *living* adds rather than a lifetime total.
   */
  readonly summons: BossSummonLedger;
  /**
   * The gameplay second the encounter first became `ACTIVE`, or `null` before it did. It is
   * the origin of `R-12.7`'s Survival enrage clock and derives from the hashed run time, so it
   * is not a separate hashed field.
   */
  activeSinceS: number | null;
  /**
   * D-685: the moving move in flight (a dash or a leap). Not hashed: every field is a pure
   * function of hashed state (the boss's position and facing, the player's position, the move's
   * windows), written the same on every replay, and it only ever lives for one move.
   */
  motion?: BossMotionState;
}

/** A moving boss move's working state (`sim/boss/boss-move-motion`). */
export interface BossMotionState {
  /** Whether a dash or a leap is running this move. */
  active: boolean;
  /** The leap's landing point, tracked through the first half of the wind-up and then held. */
  landX: number;
  landZ: number;
  /** Whether {@link landX} and {@link landZ} hold a point yet. */
  hasLand: boolean;
  /** A dash's unit direction. */
  dirX: number;
  dirZ: number;
  /** Metres moved per tick (a dash), or the leap's start point and step counter. */
  stepM: number;
  startX: number;
  startZ: number;
  step: number;
  stepsTotal: number;
  /** Bit `i` is set once living player `i` has been hit by this move. */
  hitMask: number;
  /** The record id of the move that began the motion, and whether it stuns. */
  abilityRef: string;
  heavy: boolean;
  /** Whether the move is a jump, drawn with an arc (`lifts` is publish-only). */
  lifts: boolean;
}

/** A fresh, idle motion state. */
export function createMotionState(): BossMotionState {
  return {
    active: false,
    landX: 0,
    landZ: 0,
    hasLand: false,
    dirX: 0,
    dirZ: 0,
    stepM: 0,
    startX: 0,
    startZ: 0,
    step: 0,
    stepsTotal: 0,
    hitMask: 0,
    abilityRef: "",
    heavy: false,
    lifts: false,
  };
}

/**
 * `R-12.12` — one encounter's add ledger.
 *
 * **This is the honest half of the summon wiring.** The other half — the global
 * `R-11.14` world count — has **no legitimate source in the tree** and is
 * labelled rather than invented; see `worldEnemiesAliveFor` in `boss-system`.
 */
export interface BossSummonLedger {
  /** Adds this encounter believes are alive right now (`R-12.12`'s `livingBossAdds`). */
  livingAdds: number;
  /** Bursts granted so far, for a test and a diagnostic. */
  burstsGranted: number;
  /** Adds granted since the encounter began, never decremented. */
  totalGranted: number;
}

/**
 * The `Boss` store row's field list — **the one declaration site** of which
 * encounter members the `R-16.5` fold reads.
 *
 * `02` §4.4 declares the row as *"`phaseFsm` state, `phaseIndex`, `moveIndex`,
 * `telegraphPhase`"*; `boss-fsm`'s record spells those four its own way, and
 * `BOSS_ROW_REACHES_DESIGN_NAMES` (in `boss-system`) is the consumed binding that
 * fails to compile if any of the design's four names loses its counterpart here.
 *
 * Beyond the design's four, this lists the rest of the FSM state `06` §10.3
 * requires for a reproducible replay — a row naming only the four *identifiers*
 * would leave every other future-deciding field unfolded, which is the same
 * side-channel defect one level down.
 *
 * A literal tuple, not `Object.keys` of anything, so the fold order is written
 * down rather than inherited from an object's shape (`AGENTS.md` §4).
 */
export const BOSS_ROW_FIELDS = [
  // 02 §4.4's four declared names, as boss-fsm spells them.
  "state", // "phaseFsm state"
  "phaseIndex",
  "currentMoveId", // "moveIndex" — the index of the move in flight
  "telegraphEmitted", // "telegraphPhase"
  // The rest of the FSM state 06 §10.3 requires for a reproducible replay.
  "health",
  "maxHealth",
  "stateTicksLeft",
  "deathTicksLeft",
  "enraged",
  "movePhase",
  "moveTicksLeft",
  "moveTicksTotal",
  "moveCooldowns",
  "selectedMoves",
  "steerSide",
  "steerTicksLeft",
] as const;

/** The `Boss` row field names this manifest declares. */
export type BossRowField = (typeof BOSS_ROW_FIELDS)[number];

/**
 * The minimal `World` surface `boss-store` needs — a host that carries the
 * component-store map. Declared here rather than imported from `sim/bootstrap`
 * so that `boss-store` does not depend on the bootstrap module (which imports
 * this subsystem's consumer and would rebuild the IR-8 cycle).
 */
export interface BossStoreHost {
  readonly stores: { readonly byName: ReadonlyMap<string, unknown> };
}
