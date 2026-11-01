/**
 * `sim/boss/arena-mechanics` — the two MVP arena mechanics and their tick-driven
 * state (`06` §9.6, `R-12.8`; L2, `15` §5 M4's T13).
 *
 * **`R-12.8`, verbatim.** *"A boss arena may define hazards (R-2.6) and
 * `addsAllowed` (bool). MVP mechanics: `guardian_rootbeast` places a `slamZone`
 * hazard telegraph (a ground AoE that erupts for `SLAM_ZONE_DAMAGE = 22` Fire
 * damage in `SLAM_ZONE_RADIUS_M = 5.0` m after `SLAM_ZONE_WINDUP_S = 1.0` s);
 * `finalboss_rootheart` places `bossRift` spawners that emit 3 basic enemies per
 * `RIFT_SPAWN_INTERVAL_S = 8.0` s."*
 *
 * **DATA-DRIVEN, NOT BRANCHED ON BOSS ID — the property this file is built to
 * have.** The rulebook sentence above names two *bosses*, but the pair it really
 * names is (mechanic, boss). Nothing here reads a `BossDefId`: the records declare
 * their mechanics in `arenaMechanics[]` and their phase-entry hazards in
 * `onEnterHazards[]`, and this module dispatches on **`ArenaMechanicKind`** —
 * three values, each with one implementation. A third boss with a `slamZone` is a
 * data file; a third mechanic is one entry in `ARENA_MECHANIC_KINDS` plus one
 * function.
 *
 * **`06` §13 draws the boundary.** This module defines no arena geometry: it
 * **consumes** `ArenaDef.bounds`/`obstacles`/`spawnAnchors`/`hazards` (R-2.2,
 * `07-world-stages.md`) and owns only the mechanics' *timing and effect*. So the
 * placement here is positional (a hazard at a point) and the geometry is the
 * caller's.
 *
 * **Determinism.** Every timer is a tick count (`R-16.3`, `06` §10.3). Nothing
 * here reads a clock, iterates a `Map`/`Set`/object key, or draws randomness —
 * the rift's spawn request names an archetype and a count, and the *spawn* itself
 * goes through the director's own path so enemy selection stays a single
 * concern.
 */

import { secondsToTicks } from "@/core/time";
import type { ArenaMechanicDef, ArenaMechanicKind, HazardHook } from "@/content/bosses";

/**
 * One live hazard instance (`R-2.6`, `R-12.8`). Fields are **mutable** because
 * this is live ticking state, not a content record: the wind-up drains each tick
 * and `erupted` flips exactly once. A `readonly` record here would force a
 * copy-per-tick on the hot path (`AGENTS.md` §4's no-allocation rule).
 */
export interface ActiveHazard {
  /** Which mechanic raised it (`R-12.8`). */
  readonly kind: ArenaMechanicKind;
  /** World X of the hazard centre, in metres. */
  readonly x: number;
  /** World Z of the hazard centre, in metres. */
  readonly z: number;
  /** Eruption radius in metres (`R-12.8`'s `SLAM_ZONE_RADIUS_M` for a slam). */
  readonly radiusM: number;
  /** Damage the eruption deals; `0` for a spawner mechanic. */
  readonly damage: number;
  /** The element the eruption's damage carries (`R-6.6`). */
  readonly element: "Fire" | "Physical";
  /** Ticks remaining in the telegraph before the eruption (`R-12.6`). */
  windupTicksLeft: number;
  /** The wind-up the hazard began with, for a fraction-based UI read (`R-12.6`). */
  readonly windupTicksTotal: number;
  /** Whether the eruption has already resolved — makes the effect exactly-once. */
  erupted: boolean;
}

/**
 * The arena layer's per-encounter state. One instance per encounter; the
 * `BossSystem` owns it.
 *
 * `hazards` is a plain array walked in insertion order — **not** a `Map` or a
 * `Set** (`AGENTS.md` §4): insertion order is deterministic because the hazards
 * are created in tick order at deterministic positions, whereas `Map`/object-key
 * iteration is explicitly banned for gameplay-affecting results.
 */
export interface ArenaState {
  /** Live hazards, in creation order. */
  hazards: ActiveHazard[];
  /** Ticks until the next `bossRift` emission; `0` when none is armed. */
  riftTicksLeft: number;
  /** The mechanic the rift timer is armed for, or `null` when disarmed. */
  riftMechanic: ArenaMechanicDef | null;
}

/** A fresh, empty arena state. */
export function createArenaState(): ArenaState {
  return { hazards: [], riftTicksLeft: 0, riftMechanic: null };
}

/**
 * `R-12.8` — raise a `slamZone`: a ground-AoE telegraph that **erupts after the
 * wind-up**. The hazard is created in its telegraph phase (`erupted: false`) and
 * erupts only when its wind-up has drained, which is the `06` §9.6 wording
 * verbatim (*"a ground AoE that erupts for … after … s"*).
 *
 * `damage` and `radiusM` are the record's authored values when supplied and the
 * mechanic's otherwise, so a phase can override one number without restating the
 * other (`HazardHook`).
 */
export function raiseSlamZone(
  state: ArenaState,
  x: number,
  z: number,
  mechanic: ArenaMechanicDef,
  hook?: HazardHook,
): ActiveHazard {
  const radiusM = hook?.radiusM ?? mechanic.radiusM ?? 0;
  const damage = hook?.damage ?? mechanic.damage ?? 0;
  const windupTicks = secondsToTicks(mechanic.windupS ?? 0);
  const hazard: ActiveHazard = {
    kind: "slamZone",
    x,
    z,
    radiusM,
    damage,
    // `R-12.8` names the slam's damage as Fire; declared here rather than at a
    // call site so the element cannot drift between spawns.
    element: "Fire",
    windupTicksLeft: windupTicks,
    windupTicksTotal: windupTicks,
    erupted: false,
  };
  state.hazards.push(hazard);
  return hazard;
}

/**
 * `R-12.8` — arm a `bossRift` spawner: it emits `emitCount` enemies every
 * `intervalS`. The first emission is one interval away, matching *"per
 * `RIFT_SPAWN_INTERVAL_S`"*.
 *
 * The rift's emission itself is **not** performed here. This module arms the
 * timer and reports the request; the summon/spawn path performs it, so enemy
 * creation stays in one place (`R-11.14`'s cap check, `R-11.16`'s selection).
 */
export function armBossRift(state: ArenaState, mechanic: ArenaMechanicDef): void {
  state.riftMechanic = mechanic;
  state.riftTicksLeft = secondsToTicks(mechanic.intervalS ?? 0);
}

/** A rift emission request for this tick (`R-12.8`). */
export interface RiftEmission {
  /** How many adds to emit. */
  readonly count: number;
  /** The specific archetype to emit, or `null` to draw from the region column. */
  readonly enemyDefId: string | null;
}

/** What one arena step produced. */
export interface ArenaStepResult {
  /** Hazards that erupted on this tick, already marked `erupted`. */
  readonly erupted: readonly ActiveHazard[];
  /** The rift emission due on this tick, or `null`. */
  readonly riftEmission: RiftEmission | null;
  /** Whether any hazard still has its telegraph visible this tick (`R-12.6`). */
  readonly telegraphActive: boolean;
}

/** A reusable empty result, so the no-op path allocates nothing (`AGENTS.md` §4). */
const NO_ERUPTIONS: readonly ActiveHazard[] = Object.freeze([]);

/**
 * Advance every arena mechanic by `dtTicks` ticks (`R-12.8`, `R-12.6`).
 *
 * Runs under `BossSystem` and is **frozen with it** (`06` §9.6: *"Arena mechanics
 * run under `BossSystem` and are frozen with it (R-14.3)"*) — the phase mask does
 * that, not this function.
 *
 * The hazard list is compacted in place (write index) rather than filtered, so
 * the per-tick path allocates nothing. A hazard is removed only after it has
 * erupted **and** reported, so the caller sees it exactly once.
 */
export function stepArena(state: ArenaState, dtTicks: number): ArenaStepResult {
  let erupted: ActiveHazard[] | null = null;
  let telegraphActive = false;

  if (dtTicks <= 0) {
    return { erupted: NO_ERUPTIONS, riftEmission: null, telegraphActive: false };
  }

  // Compact in place: `write` is where the next surviving hazard goes.
  let write = 0;
  for (let read = 0; read < state.hazards.length; read += 1) {
    const hazard = state.hazards[read]!;
    if (hazard.windupTicksLeft > 0) {
      hazard.windupTicksLeft -= dtTicks;
      if (hazard.windupTicksLeft < 0) hazard.windupTicksLeft = 0;
    }
    if (!hazard.erupted && hazard.windupTicksLeft === 0) {
      // Eruption: exactly once, and the *only* moment the damage exists.
      hazard.erupted = true;
      if (erupted === null) erupted = [];
      erupted.push(hazard);
      continue; // consumed — do not retain it
    }
    if (!hazard.erupted) telegraphActive = true;
    state.hazards[write] = hazard;
    write += 1;
  }
  state.hazards.length = write;

  let riftEmission: RiftEmission | null = null;
  if (state.riftMechanic !== null && state.riftTicksLeft > 0) {
    state.riftTicksLeft -= dtTicks;
    if (state.riftTicksLeft <= 0) {
      const mechanic = state.riftMechanic;
      state.riftTicksLeft = secondsToTicks(mechanic.intervalS ?? 0);
      riftEmission = {
        count: mechanic.emitCount ?? 0,
        enemyDefId: mechanic.emitEnemyDefId ?? null,
      };
    }
  }

  return {
    erupted: erupted ?? NO_ERUPTIONS,
    riftEmission,
    telegraphActive,
  };
}

/**
 * `R-12.8` — the arena-mechanic **dispatch table**: one entry per kind, keyed by
 * the kind itself.
 *
 * **Why a table and not a branch.** `AGENTS.md` §3 permits exactly one place to
 * dispatch on a content kind — the kind's registry (`10` §9 E1/E3). A
 * `if (hook.kind === "slamZone")` at a call site is that same defect one level
 * down: adding a third mechanic would mean editing this function, which is what
 * "adding one is a new file plus a registry entry" forbids. With a table, a new
 * mechanic is a new entry here plus its own function — and the *call sites* never
 * change.
 *
 * The table is a `ReadonlyMap`, and it is **only ever looked up, never iterated**
 * (`AGENTS.md` §4 bans `Map` iteration for gameplay-affecting results): the
 * lookup key comes from the record's declaration, not from walking the table.
 */
type HazardRaiser = (
  state: ArenaState,
  mechanic: ArenaMechanicDef,
  hook: HazardHook,
  playerX: number,
  playerZ: number,
) => void;

const HAZARD_RAISERS: ReadonlyMap<ArenaMechanicKind, HazardRaiser> = new Map<
  ArenaMechanicKind,
  HazardRaiser
>([
  [
    "slamZone",
    (state, mechanic, hook, playerX, playerZ): void => {
      // `R-12.8`: a ground AoE that erupts after its wind-up.
      raiseSlamZone(state, playerX, playerZ, mechanic, hook);
    },
  ],
  [
    "bossRift",
    (state, mechanic): void => {
      // `R-12.8`: a spawner. Re-armed rather than stacked — the spawner is a
      // property of the arena, so entering a phase resets its cadence instead of
      // creating a second emitter for the same arena.
      armBossRift(state, mechanic);
    },
  ],
]);

/**
 * `R-12.5` — raise every hazard a phase declares in its `onEnterHazards`, at the
 * player's current position. Called when a phase is entered, which is the
 * `onEnter` half of *"the phase's `onEnter` effects run (spawn hazards, summon
 * pack)"*.
 *
 * Dispatch is a **table lookup on the mechanic's own kind**, so this function
 * names no kind and a new mechanic needs no edit here.
 */
export function raisePhaseHazards(
  state: ArenaState,
  hooks: readonly HazardHook[],
  playerX: number,
  playerZ: number,
  mechanicFor: (kind: ArenaMechanicKind) => ArenaMechanicDef | undefined,
): void {
  for (const hook of hooks) {
    const mechanic = mechanicFor(hook.kind);
    if (mechanic === undefined) continue;
    const raise = HAZARD_RAISERS.get(mechanic.kind);
    if (raise === undefined) continue;
    raise(state, mechanic, hook, playerX, playerZ);
  }
}
