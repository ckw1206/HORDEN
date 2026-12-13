/**
 * `sim/session/run-termination` — the run's **terminal transition** (`01`
 * R-1.11, R-1.12, R-1.14, R-1.16, R-7.8; `05` §6.1; `10` §3.1's `sim/session`). Public export: {@link stepRunTermination}, {@link playerIsDead},
 * {@link endRunManually}.
 *
 * ## Why it exists
 *
 * `StageSystem` writes `run.outcome = "won"` only through the final-boss kill;
 * this module is the writer of `"lost"`. `R-1.12` gives Survival **no victory
 * state** — *"the run ends only on player death or manual exit"* — so without a
 * `"lost"` writer a Survival run could never end.
 *
 * ## What it does
 *
 * Two of `R-1.11`'s three end conditions are reachable without a damage source,
 * and this module implements exactly those:
 *
 * | `R-1.11` clause | Condition | This module |
 * |---|---|---|
 * | (a) the final boss dies | `Outcome.victory` | **not here** — `StageSystem`'s `RUN_COMPLETE` (`R-12.13`) |
 * | (b) the player dies | `failure` | **here** — {@link playerIsDead} |
 * | (c) "Exit run" from the pause menu | `abandoned` | **here** — {@link endRunManually} |
 *
 * On either, it performs `R-1.14`'s legal `RUN_ACTIVE → RUN_RESULTS` transition
 * through the **session FSM** (never by assigning a phase — *"transitions are the
 * only way state changes"*), writes the world's stored outcome, emits `02` §8.2's
 * `RunEnded` with `R-1.11`'s vocabulary, and hands the ending tick to a
 * **caller-supplied payload builder**.
 *
 * ## Why the payload builder is injected, and not imported
 *
 * `sim/bootstrap` imports `sim/session`, and
 * `sim/progression/loadout.ts`,
 * `run-result.ts` and `world-progression.ts` each `import type { World }` from
 * `../bootstrap`, so `sim/session → sim/progression → sim/bootstrap → sim/session`
 * is an **`IR-8` cycle** — measured, by `tests/architecture/layers.test.ts`'s
 * `findCycle`, the first time this module imported `buildRunResult` directly.
 *
 * The fix is at the boundary, not the call sites (`AGENTS.md` §3 — *"if a change
 * forces edits scattered across unrelated modules, the boundary is wrong"*):
 * this module declares the **shape** it needs ({@link RunResultBuilder}) and
 * `sim/systems/run-termination-system` — which is allowed to import both
 * subtrees, exactly as `sim/systems/stage-system` imports `sim/stage` and
 * `sim/spawn` — supplies the real `buildRunResult`. `sim/session` therefore stays
 * free of `sim/progression` and the graph stays acyclic (`10` §5 IR-8).
 *
 * This is the same shape `sim/boss`'s `BossStoreHost`, `sim/combat`'s `StoreHost`
 * and `sim/spawn`'s `SpawnDrainWorld` already use for the same reason — a fourth
 * instance of an existing pattern, not a new mechanism.
 *
 * ## `R-7.8`'s lockout, and what this module does *not* claim about it
 *
 * `R-7.8`: *"When the player's health reaches 0, the run immediately transitions
 * to `RUN_RESULTS` with outcome `failure`, after a `PLAYER_DEATH_LOCKOUT_S = 1.2` s
 * death animation during which the sim continues for `DEATH_DURATION_S` then
 * freezes gameplay systems."*
 *
 * So the transition is **not** on the tick health reaches 0 — it is after the
 * lockout. {@link playerIsDead} answers "has the player's health reached 0, and
 * has the lockout elapsed", and the lockout is timed from the tick death is first
 * observed, tracked on the run state so it survives across ticks.
 *
 * ## Reachability
 *
 * The run has a real player entity (`sim/player/player-entity`), and the
 * damage→FSM bridge lets enemies hit it, so {@link playerIsDead} fires in live
 * play. {@link playerDeathTick} reads the latch before the `Player` row guard:
 * the `Player` row's despawn must not silence the predicate before the `R-7.8`
 * lockout expires.
 *
 * ## Determinism (`AGENTS.md` §4, R-18.9)
 *
 * Integer tick arithmetic and keyed store reads; no clock, no RNG, no iteration
 * order consulted for a result. The death deadline is a function of two folded
 * world fields (`Health.health`, `Health.dyingUntilTick`) and `world.tick`, plus
 * the `diedAtTick` latch, which lives on `Sim.terminationScratch` and is **not**
 * in `stateHash(world)`'s hashed domain. The latch's absence from the hash is not
 * a determinism gap: it is recomputed from those folded inputs the same way every
 * run, so two runs of one seed answer identically whether or not the field is
 * folded.
 */

import type { EntityHandle } from "@/core/ecs";
import { TICKS_PER_SECOND } from "@/core/time";
import { PLAYER_DEATH_LOCKOUT_S } from "@/content/hazards";
// `R-7.6` — `DEATH_DURATION_S = 0.4` s in ticks, from its declaration site in
// `sim/lifecycle` (which `sim/combat/health` also re-exports). Read only to
// recover the tick death was observed from the `DYING` clock's expiry.
import { DEATH_DURATION_TICKS } from "@/sim/lifecycle";
import type { SessionPhase } from "@/core/content-enums";

/**
 * The `RunResult` seam, declared **structurally** so this module
 * needs no import of `sim/progression` (see the module header: that import is the
 * `IR-8` cycle).
 *
 * The shape is `sim/progression`'s `RunResult`; declaring the two fields a caller
 * here actually reads would be too narrow — a consumer of the ending tick wants
 * the whole payload. So the type is **injected as a type parameter** by the
 * system that supplies the builder, and this module stays agnostic: it carries
 * `TResult` from the builder straight into `TerminationOutcome`.
 */
export type RunResultBuilder<TResult> = (world: RunWorld, abandoned: boolean) => TResult;

/**
 * The `World` shape this module reads, named as a structural boundary (`AGENTS.md`
 * §3's type-ownership rule: a shared type is declared at or below the lowest layer
 * that produces it). It is `sim/bootstrap`'s `World`, restated as the three fields
 * here actually touch — `tick`, `run`, `stores` — so the module compiles against
 * the real world structurally and cannot be tempted into a `sim/progression`
 * import for a richer type.
 */
export interface RunWorld {
  /** `R-1.1` — the monotonic tick counter. */
  readonly tick: number;
  /** `R-1.14`/`R-1.11` — the session phase and stored outcome. */
  readonly run: {
    phase: SessionPhase;
    outcome: "won" | "lost" | null;
    runTimeS: number;
  };
  /** `02` §2.2 — the per-world component stores, keyed by `02` §4.4 name. */
  readonly stores: { readonly byName: { get(name: string): unknown } };
}

/**
 * `R-7.8` — `PLAYER_DEATH_LOCKOUT_S` in ticks, via `R-1.1`'s conversion
 * (`secondsToTicks` at `TICKS_PER_SECOND = 60` gives `1.2 × 60 = 72`).
 *
 * The value itself is read from its L1 declaration site (`@/content/hazards`),
 * never restated; only the conversion happens here.
 */
export const PLAYER_DEATH_LOCKOUT_TICKS = Math.round(PLAYER_DEATH_LOCKOUT_S * TICKS_PER_SECOND);

/**
 * `R-7.8` — the tick by which a run in which the player has died must be in
 * `RUN_RESULTS`, or `null` when the player is alive (or has no health record).
 *
 * **When a latch is available it is read FIRST.** A death that has already been
 * recorded is answered from the record, never from a handle: the `Player` row is
 * despawned `R-7.6`'s `DEATH_DURATION_S = 0.4` s (24 ticks) after death, but the
 * lockout runs `R-7.8`'s `PLAYER_DEATH_LOCKOUT_S = 1.2` s (72 ticks), so the row
 * vanishes **48 ticks before** the predicate is allowed to answer `true`. A read
 * ordered after the row guard discards the latch at the one moment it is
 * load-bearing — the defect measured in live driving,
 * where every death left the run `RUN_ACTIVE`/`outcome=null` forever.
 *
 * The row guard stays exactly where the rule needs it — consult it only when no
 * death has been recorded, where it answers the question it is for ("this world
 * has no player **yet**") and not the different question "has the player died
 * **already**". A world that never had a player never arms the latch, so it still
 * answers `null` in both directions.
 *
 * @param world the world to read. Never mutated.
 * @param latch the caller's {@link DeathLatch}, when it has one (production passes
 *   `sim.terminationScratch`; a latchless call is a pure read only correct while
 *   the row is alive).
 * @returns the tick `RUN_RESULTS` becomes legal, or `null` if no death is known.
 */
export function playerDeathTick(world: RunWorld, latch?: DeathLatch): number | null {
  if (latch !== undefined) {
    // First: the record, if death has been observed at all. This is what survives
    // the despawn.
    if (latch.diedAtTick >= 0) return latch.diedAtTick + PLAYER_DEATH_LOCKOUT_TICKS;

    // Nothing recorded yet, so the row guard is the right gate — the world may
    // genuinely have no player to observe yet, which must not read as a death.
    const handle = playerHandle(world);
    if (handle === undefined) return null;
    const record = healthRecordFor(world, handle);
    if (record === undefined) return null;

    // `R-7.8` reads "the player's health reaches 0".
    if (record.health <= 0) {
      // `R-7.6`: "The same tick `health ≤ 0` is **first** observed, `EntityDied`
      // fires." That word *first* is why the origin is latched here and never
      // re-derived: `dyingUntilTick` is re-armed by `HealthSystem` every tick the
      // entity sits at ≤ 0 past its window (measured: 224 → 299 across 75 ticks),
      // and deriving the lockout from it makes the deadline wander.
      latch.diedAtTick = world.tick;
      return latch.diedAtTick + PLAYER_DEATH_LOCKOUT_TICKS;
    }
    return null;
  }

  // No latch available (a pure read). The row must be alive for this path to
  // answer at all; fall back to `R-7.6`'s `DYING` clock, which is only correct
  // while the window is still armed and before it is re-armed.
  const handle = playerHandle(world);
  if (handle === undefined) return null;
  const record = healthRecordFor(world, handle);
  if (record === undefined) return null;
  if (record.health > 0) return null;

  const dyingUntil = record.dyingUntilTick;
  if (dyingUntil < 0) return world.tick + PLAYER_DEATH_LOCKOUT_TICKS;
  return dyingUntil - DEATH_DURATION_TICKS + PLAYER_DEATH_LOCKOUT_TICKS;
}

/**
 * The latched tick the player's death was **first observed** (`R-7.6`), held in
 * {@link TerminationScratch} so it survives across ticks.
 *
 * Mutable and on `Sim`, deliberately: it is a latch over a remembered observation,
 * not a field of the world the tick recomputes, and the world already carries the
 * two things it is derived from (`Health.health`, `Health.dyingUntilTick`), both
 * folded by `R-16.5`. Re-deriving it from a field that mutates was the bug this
 * latch replaced.
 */
export interface DeathLatch {
  /** The tick `health ≤ 0` was first observed, or `-1` while the player lives. */
  diedAtTick: number;
}

/**
 * `R-1.11(b)`/`R-7.8` — whether the player has died **and** the `R-7.8` lockout
 * has elapsed, so the run must now enter `RUN_RESULTS`.
 *
 * Deliberately a conjunction of two separately-testable facts, so a test can
 * assert the negative direction (health 0 but lockout still running ⇒ not dead)
 * without having to fake a tick.
 */
export function playerIsDead(world: RunWorld, latch?: DeathLatch): boolean {
  const at = playerDeathTick(world, latch);
  return at !== null && world.tick >= at;
}

/**
 * The player's entity handle, or `undefined` when the world has no player.
 *
 * Reads the `Player` store's row set — the same accessor
 * `enemy-movement-system`'s `playerHandleOf` uses, and for the same reason: the
 * `Player` store is the design's own seat for "which entity is the player"
 * (`02` §4.4). **It is classified `"built"` and a writer exists** (`sim/player/player-entity`'s `allocatePlayerEntity`, called from
 * `bootstrapSim`), so in a live run this returns a REAL handle which is what lets
 * `R-7.8`'s death path address the player at all. One
 * player in the MVP (`02` §4.4: "Exactly one live instance"), so "the first row" is the whole answer and
 * no iteration order decides anything.
 */
function playerHandle(world: RunWorld): EntityHandle | undefined {
  const store = world.stores.byName.get("Player") as
    { forEachRow?(fn: (index: number, row: Record<string, number>) => void): void } | undefined;
  if (store?.forEachRow === undefined) return undefined;
  let found: EntityHandle | undefined;
  store.forEachRow((index) => {
    if (found === undefined) found = index as EntityHandle;
  });
  return found;
}

/** The player's health record, or `undefined` when it carries none. */
function healthRecordFor(
  world: RunWorld,
  handle: EntityHandle,
): { health: number; dyingUntilTick: number } | undefined {
  const store = world.stores.byName.get("Health") as
    | { peek?(handle: EntityHandle): { health: number; dyingUntilTick: number } | undefined }
    | undefined;
  return store?.peek?.(handle);
}

/**
 * The result of one termination tick — plain data, so a caller and a test can
 * distinguish "ended now" from "already ended" and see *why*.
 */
export interface TerminationOutcome<TResult = unknown> {
  /** Whether this tick performed the `RUN_RESULTS` transition. */
  readonly ended: boolean;
  /** Whether the run had already ended before this tick. */
  readonly alreadyEnded: boolean;
  /** `R-1.11` — the rulebook outcome written, or `null` when still running. */
  readonly outcome: "victory" | "failure" | "abandoned" | null;
  /** `05` §6 — the frozen payload, built on the ending tick only. */
  readonly result: TResult | null;
}

/** A reusable record so the per-tick path allocates nothing (`AGENTS.md` §4). */
export interface TerminationScratch<TResult = unknown> extends DeathLatch {
  ended: boolean;
  alreadyEnded: boolean;
  outcome: "victory" | "failure" | "abandoned" | null;
  result: TResult | null;
  /** `R-1.11(c)` — latched by {@link endRunManually} and consumed here. */
  abandoned: boolean;
}

/** A fresh termination scratch record, owned by the caller (`Sim`). */
export function createTerminationScratch<TResult = unknown>(): TerminationScratch<TResult> {
  return {
    ended: false,
    alreadyEnded: false,
    outcome: null,
    result: null,
    abandoned: false,
    // `R-7.6`'s "first observed" latch (`DeathLatch`).
    diedAtTick: -1,
  };
}

/**
 * `R-1.11(c)` — request a manual end (the pause menu's "Exit run").
 *
 * Sets the latch {@link stepRunTermination} consumes on the next tick. It does
 * **not** transition the phase itself: `R-1.14` gives `PAUSED → RUN_RESULTS` as a
 * legal exit, but the transition's timing is the session's, and a UI-triggered
 * phase write straight from a command would bypass `R-1.16`'s guard. Latching and
 * letting the tick decide is the smallest reversible seam (`AGENTS.md` §8) and it
 * keeps every phase write in one place.
 */
export function endRunManually<TResult>(scratch: TerminationScratch<TResult>): void {
  scratch.abandoned = true;
}

/**
 * The two world members the transition needs, which `sim/bootstrap`'s `World`
 * satisfies structurally. Declared here rather than imported so this module
 * stays acyclic (see the module header on the `IR-8` cycle).
 */
export interface TerminationHost {
  /** `02` §2.2's world row. */
  readonly world: RunWorld;
  /** `R-1.14` — the session FSM, the only way the phase changes. */
  readonly session: { tryTransition(to: "RUN_RESULTS"): unknown | null };
  /** `02` §8.1's injected event sink. */
  readonly events: {
    emit(event: { kind: "RunEnded"; outcome: string; runTimeS: number; tick: number }): void;
  };
}

/**
 * `R-1.11`/`R-1.14`/`R-1.16` — advance the run's termination by one tick.
 *
 * Order within the tick, and why:
 *
 * 1. **Already ended?** `R-1.14`'s `RUN_RESULTS` has no exit back into a live
 *    phase, and `05` §6.4 requires the payload be computed once. A second call
 *    returns the latched answer and mutates nothing.
 * 2. **`R-1.16`'s guard.** *"A run may not enter `RUN_RESULTS` … before
 *    `MIN_RUN_TICKS = 60` ticks have elapsed; a death in that window is still
 *    processed normally on the following tick."* The guard is the FSM's
 *    (`sim/session/session-fsm`), and this function **asks** rather than
 *    re-implementing: `tryTransition` refuses `RUN_RESULTS` inside the window, so
 *    the death is retried next tick, exactly as the rule says.
 * 3. **Manual exit first, then death.** `R-1.11(c)` is the player's deliberate
 *    act; if the player hits "Exit run" on the same tick a lethal hit lands, the
 *    abandonment is the truer description of what happened, and `R-15.1` counts
 *    both as a failure for statistics either way.
 * 4. **Write the stored outcome, then emit `RunEnded`, then build the payload.**
 *    `05` §6.4 reads the payload from the world's frozen state, so the world must
 *    already carry the outcome when the builder runs.
 *
 * @param host the sim handle (or anything shaped like it); its `world` and
 *   `session` are mutated on an ending tick and untouched otherwise.
 * @param scratch caller-owned, reused across ticks (`AGENTS.md` §4).
 * @param buildResult the payload builder — `sim/progression`'s `buildRunResult`
 *   in production, supplied by `sim/systems/run-termination-system`.
 */
export function stepRunTermination<TResult>(
  host: TerminationHost,
  scratch: TerminationScratch<TResult>,
  buildResult: RunResultBuilder<TResult>,
): TerminationOutcome<TResult> {
  if (scratch.ended) {
    scratch.alreadyEnded = true;
    return scratch;
  }

  const world = host.world;
  const abandoned = scratch.abandoned;
  // The latch is threaded through so the lockout's origin is `R-7.6`'s "first
  // observed" tick, not a field that mutates underneath it.
  const died = !abandoned && playerIsDead(world, scratch);
  if (!abandoned && !died) return scratch;

  // `R-1.16` + `R-1.14`: the FSM owns the legality of this transition, including
  // the minimum-duration guard and the phase the run is in. A refusal inside the
  // 60-tick window leaves `RUN_ACTIVE` and the death is retried next tick.
  const refusal = host.session.tryTransition("RUN_RESULTS");
  if (refusal !== null) return scratch;

  // The stored outcome is written where `R-1.11`'s other writer writes it
  // (`StageSystem` sets `"won"`), so the field has one meaning with two writers
  // that agree. Both of R-1.11's non-victory clauses are `"lost"` in the world's
  // own vocabulary: the field cannot distinguish a death from a manual exit, and
  // `sim/progression/run-result`'s `RULEBOOK_OUTCOME` is the one place that turns
  // `"lost"` into `failure` or `abandoned` — via the `abandoned` argument passed
  // below, not via a second stored word invented here.
  world.run.outcome = "lost";

  host.events.emit({
    kind: "RunEnded",
    // `02` §8.2's payload, in the catalogue's own vocabulary. `abandoned` is
    // `R-1.11(c)`; a death is `R-1.11(b)`/`R-7.8`.
    outcome: abandoned ? "abandoned" : "failure",
    runTimeS: world.run.runTimeS,
    tick: world.tick,
  });

  const result = buildResult(world, abandoned);

  scratch.ended = true;
  scratch.result = result;
  scratch.outcome = abandoned ? "abandoned" : "failure";
  scratch.abandoned = false;
  return scratch;
}

/**
 * `R-1.11(a)` — end the run as a victory: emit `RunEnded` and build the payload,
 * once. The caller (`StageSystem`) has already moved the session to `RUN_RESULTS`
 * and written `run.outcome = "won"`, so the builder reads a world that carries the
 * outcome, the same order {@link stepRunTermination} keeps for a death. A second
 * call returns the latched scratch untouched (`05` §6.4).
 */
export function finishRunVictory<TResult>(
  host: TerminationHost,
  scratch: TerminationScratch<TResult>,
  buildResult: RunResultBuilder<TResult>,
): TerminationOutcome<TResult> {
  if (scratch.ended) {
    scratch.alreadyEnded = true;
    return scratch;
  }
  const world = host.world;
  host.events.emit({
    kind: "RunEnded",
    outcome: "victory",
    runTimeS: world.run.runTimeS,
    tick: world.tick,
  });
  scratch.result = buildResult(world, false);
  scratch.ended = true;
  scratch.outcome = "victory";
  return scratch;
}

/**
 * D-682 — end a goddess defense run: the goddess fell (`failure`) or the vigil was banked
 * (`victory`). The same order as {@link stepRunTermination}: the FSM's transition first (a refusal
 * inside `R-1.16`'s window retries next tick), then the stored outcome, `RunEnded`, the payload.
 */
export function finishDefenseRun<TResult>(
  host: TerminationHost,
  scratch: TerminationScratch<TResult>,
  buildResult: RunResultBuilder<TResult>,
  won: boolean,
): TerminationOutcome<TResult> {
  if (scratch.ended) {
    scratch.alreadyEnded = true;
    return scratch;
  }
  const world = host.world;
  if (host.session.tryTransition("RUN_RESULTS") !== null) return scratch;
  world.run.outcome = won ? "won" : "lost";
  host.events.emit({
    kind: "RunEnded",
    outcome: won ? "victory" : "failure",
    runTimeS: world.run.runTimeS,
    tick: world.tick,
  });
  scratch.result = buildResult(world, false);
  scratch.ended = true;
  scratch.outcome = won ? "victory" : "failure";
  return scratch;
}

/**
 * `R-1.12` — whether **Survival** has any terminal state other than death or
 * manual exit.
 *
 * `R-1.12`, quoted: *"The run ends only on player death or manual exit. There is
 * no victory state."* This is exported as a predicate rather than left implicit
 * because it is a rule a fixture must hold the sim to in **both** directions: a
 * Survival run that reached a `victory` outcome would violate `R-1.12`, and a
 * test that only asserted "Survival can end" would not catch it.
 *
 * Classic is not covered: `R-1.11(a)` gives it a victory.
 */
export function survivalHasNoVictory(outcome: "victory" | "failure" | "abandoned"): boolean {
  return outcome !== "victory";
}
