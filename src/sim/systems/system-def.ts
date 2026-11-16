/**
 * `sim/systems/system-def` — the system descriptor and phase-mask vocabulary
 * (`02` §5.1/§5.2/§5.6, charter §2.4). A **leaf** module: it imports only
 * `core` and is imported by both `sim/systems/registry` (the table) and each
 * concrete system file. It exists so a system file can name `SystemDef` and
 * `phaseMask` without importing `registry`, which imports the system file to
 * list it — a cycle `IR-8` forbids (`dependency-cruiser` `no-circular`, no
 * type-only exemption).
 *
 * Systems are **data-registered, not hardcoded in a loop** (charter §2.4): each
 * is a `SystemDef` descriptor carrying a stable `id`, an integer `order` key and
 * a `phaseMask`, and the scheduler sorts by `order` and executes. Adding a
 * system is a new file plus one registry line (`02` §5.6) — no `switch` on a
 * system id anywhere, and no system is special-cased.
 *
 * Determinism (`AGENTS.md` §4, R-16.4). The execution order must be **total and
 * stable** so two runs of the same seed produce byte-identical results. Order
 * keys are spaced by `ORDER_GAP` (`02` §5.2) so a new system can be inserted
 * between two neighbours without renumbering, and a tie on `order` is broken on
 * ascending `id` lexicographic (`02` §5.2) — encoded, never left partial.
 */

import type { SessionPhase } from "@/core/content-enums";
import type { InputFrame } from "@/core/input";
import type { Sim } from "../bootstrap";

/**
 * A stable string identifying a system (`02` §5.1, e.g. `"PlayerMovementSystem"`).
 * It is the `id` field of `SystemDef`, not a content-enum union: the registry is
 * keyed by a plain string so a new system is a new file, not an edit to a union.
 */
export type SystemId = string;

/**
 * Which session phases a system runs in, as a bitmask (`02` §5.1's `phaseMask`,
 * R-14.3). Build one with `phaseMask(...)` rather than OR-ing raw bits, so the
 * mask is derived from the phase set and never a hand-counted literal.
 */
export type SessionPhaseMask = number;

/**
 * The `SystemDef` descriptor (`02` §5.1). Every field is here for a reason:
 * `id` and `order` drive the total order; `phaseMask` is the R-14.3 gate;
 * `needsRender` is `false` for every sim system because the sim never renders
 * (charter §2.3); `run` is the system body.
 */
export interface SystemDef {
  /** Stable string id (R-16.4's tie-break key). */
  readonly id: SystemId;
  /** Integer ordering key; spaced by `ORDER_GAP` (`02` §5.2). */
  readonly order: number;
  /** The R-14.3 phase gate. */
  readonly phaseMask: SessionPhaseMask;
  /** Sim-side systems never render (charter §2.3). */
  readonly needsRender: false;
  /** The system body, called once per fixed step it is enabled. */
  run(sim: Sim, input: InputFrame): void;
}

/**
 * The integer gap between successive order keys (`02` §5.2): keys are spaced by
 * **100** so an insertion between two systems (`order: 350`) renumbers nothing.
 * A later system may use an off-gap key when it must sit between two others.
 */
export const ORDER_GAP = 100;

/**
 * One bit per `SessionPhase` (R-1.14), in declaration order. `BOOTSTRAP` gets a
 * bit because it is a phase; R-14.3 gives it no column, so no system sets its
 * bit — that is what makes "no system runs during bootstrap" explicit.
 */
export const SESSION_PHASE_BIT: Readonly<Record<SessionPhase, number>> = Object.freeze({
  BOOTSTRAP: 1 << 0,
  RUN_ACTIVE: 1 << 1,
  LEVEL_UP: 1 << 2,
  PAUSED: 1 << 3,
  BOSS_INTRO: 1 << 4,
  REGION_TRANSITION: 1 << 5,
  RUN_RESULTS: 1 << 6,
});

/** OR the bits of the named phases into a `SessionPhaseMask` (R-14.3). */
export function phaseMask(...phases: readonly SessionPhase[]): SessionPhaseMask {
  let mask = 0;
  for (const phase of phases) {
    mask |= SESSION_PHASE_BIT[phase];
  }
  return mask;
}

/**
 * Whether a mask enables the given phase (R-14.3). The scheduler's single gate;
 * no system id appears in it, so no system is special-cased.
 */
export function maskIncludes(mask: SessionPhaseMask, phase: SessionPhase): boolean {
  return (mask & SESSION_PHASE_BIT[phase]) !== 0;
}

/**
 * The session phase set in which the run timer (R-1.15) — and therefore every
 * ability cooldown (R-14.3/R-5.17) — advances: `RUN_ACTIVE` or `BOSS_INTRO`.
 *
 * This is the **one** implementation of that predicate. `sim/step` uses it to
 * gate `runTimeS`, and `sim/abilities/ability-system` uses it to gate cooldowns,
 * so the rule has a single owner rather than a copy per consumer (it is never re-derived). It lives in this leaf module — which imports
 * only `core` — so both callers reach it without an import cycle.
 */
export function runTimerAdvances(phase: SessionPhase): boolean {
  return phase === "RUN_ACTIVE" || phase === "BOSS_INTRO";
}

/**
 * `R-14.4` / `R-9.8` step 2 — whether the session is in the level-up grace window:
 * `LEVEL_UP` with the level-up FSM in `LU_GRACE` (`05` §3.3).
 */
export function inLevelUpGrace(sim: Pick<Sim, "world">): boolean {
  const world = sim.world;
  return world.run.phase === "LEVEL_UP" && world.progression.levelUpState === "LU_GRACE";
}

/**
 * The phase the scheduler runs a tick in (`R-14.3`, `R-14.4`). It is the live
 * session phase, except that the `LEVEL_UP_GRACE_TICKS` grace ticks run gameplay
 * systems as in `RUN_ACTIVE`; `sim/step` withholds the player's input on those
 * ticks. Once grace ends the live phase governs and gameplay freezes.
 */
export function schedulingPhase(sim: Pick<Sim, "world">): SessionPhase {
  return inLevelUpGrace(sim) ? "RUN_ACTIVE" : sim.world.run.phase;
}
