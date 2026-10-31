/**
 * `sim/systems/registry` — the data-driven system scheduler table
 * (`02` §5.1/§5.2/§5.6, charter §2.4, `02` §2.2's `registry` row, `15` §5 M1 T4).
 *
 * Systems are **data-registered, not hardcoded in a loop** (charter §2.4): each is
 * a `SystemDef` descriptor carrying a stable `id`, an integer `order` key and a
 * `phaseMask`, and the scheduler sorts by `order` and executes. Adding a system is
 * a new file plus one registry line (`02` §5.6) — no `switch` on a system id
 * anywhere, and no system is special-cased here.
 *
 * Determinism (AGENTS.md §4, R-16.4). The execution order must be **total and
 * stable** so two runs of the same seed produce byte-identical results. Order
 * keys are spaced by `ORDER_GAP` (`02` §5.2) so a new system can be inserted
 * between two neighbours without renumbering, and a tie on `order` is broken on
 * ascending `id` lexicographic (`02` §5.2) — encoded, never left partial.
 *
 * Scope (`15` §5 M1, `AGENTS.md` §5). M1's world holds a player capsule and
 * nothing else; no gameplay system file exists yet, so `REGISTRY` is empty. The
 * infrastructure below is what a system's one-line registration uses. The
 * `02` §5.3 rows M1 does **not** register are listed in the task report, each
 * with the milestone that owns it; scaffolding them here would be the placeholder
 * modules `AGENTS.md` §5 forbids.
 */

import type { SessionPhase } from "@/core/content-enums";
import type { InputFrame } from "@/core/input";
import type { Sim } from "../bootstrap";
import { DamageSystem } from "./damage-system";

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
 * Sort descriptors by ascending `order`, tie-broken on ascending `id`
 * lexicographic (`02` §5.2), returning a new array and leaving the input alone.
 *
 * The comparator is a total order over distinct ids and uses only integer and
 * string comparison — no `Array.sort` default (which is string-lexicographic on
 * stringified values and would mis-sort numbers) and no transcendental-derived
 * key (R-16.6, R-16.4). Two runs over the same list therefore produce the same
 * sequence, which is what makes execution order deterministic.
 */
export function sortSystems(defs: readonly SystemDef[]): SystemDef[] {
  return [...defs].sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    if (a.id < b.id) return -1;
    if (a.id > b.id) return 1;
    return 0;
  });
}

/**
 * Validate a registry per `02` §5.2: no two systems share an `order`, and every
 * `SystemId` appears exactly once. `02` §5.6 additionally requires each system's
 * `phaseMask` to be **non-empty** — an empty mask is a system that can never run
 * in any phase, so it is rejected here rather than silently dropped at runtime.
 * This is a load-time check (`AGENTS.md` §4, "data is validated at load, then
 * trusted"), and each failure names the offending id and value so a diagnostics
 * reader need not diff the table by eye.
 */
export function validateRegistry(defs: readonly SystemDef[]): void {
  const orderToId = new Map<number, SystemId>();
  const seenIds = new Set<SystemId>();

  for (const def of defs) {
    if (seenIds.has(def.id)) {
      throw new Error(
        `SystemRegistry: duplicate SystemId "${def.id}" — every SystemId must appear exactly once (02 §5.2).`,
      );
    }
    seenIds.add(def.id);

    const clash = orderToId.get(def.order);
    if (clash !== undefined) {
      throw new Error(
        `SystemRegistry: order ${def.order} is shared by "${clash}" and "${def.id}" — no two systems may share an order (02 §5.2).`,
      );
    }
    orderToId.set(def.order, def.id);

    if (def.phaseMask === 0) {
      throw new Error(
        `SystemRegistry: system "${def.id}" has an empty phaseMask — it would never run in any phase (02 §5.6).`,
      );
    }
  }
}

/**
 * A validated, ordered registry: `02` §5.6's scheduler half. `defs` is frozen in
 * ascending order so the sequence any consumer reads is already total; `run`
 * executes the enabled systems in that sequence for one fixed step.
 */
export interface SystemRegistry {
  /** The systems in execution order (frozen). */
  readonly defs: readonly SystemDef[];
  /** Execute every system whose `phaseMask` enables `phase`, in order (R-14.3). */
  run(sim: Sim, input: InputFrame, phase: SessionPhase): void;
}

/**
 * Build a `SystemRegistry` from descriptors: validate (`02` §5.2), then sort
 * (`02` §5.2). The result is immutable, so no consumer can reorder the table
 * after validation and break determinism (R-16.4).
 */
export function createSystemRegistry(defs: readonly SystemDef[]): SystemRegistry {
  validateRegistry(defs);
  const ordered = Object.freeze(sortSystems(defs));
  return {
    defs: ordered,
    run(sim: Sim, input: InputFrame, phase: SessionPhase): void {
      for (const def of ordered) {
        if (maskIncludes(def.phaseMask, phase)) {
          def.run(sim, input);
        }
      }
    },
  };
}

/**
 * M1's registered systems. M2 appends the `DamageSystem` (`02` §5.3 row 10);
 * the remaining M2 systems (`TargetingSystem`, `AbilitySystem`,
 * `ProjectileSystem`, `CollisionSystem`, `StatusEffectSystem`) land with their
 * own tasks. `AGENTS.md` §5 forbids placeholder modules for later milestones, so
 * only the system this change delivers is listed. This is the table `02` §5.6's
 * one-line registration appends to; it is materialised through
 * `createSystemRegistry` so the load-time validation runs over what it holds.
 */
const REGISTRY_DEFS: readonly SystemDef[] = [DamageSystem];

/** The validated, ordered registry the sim runs (`02` §5.1). */
export const REGISTRY: SystemRegistry = createSystemRegistry(REGISTRY_DEFS);
