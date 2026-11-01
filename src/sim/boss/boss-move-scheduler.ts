/**
 * `sim/boss/boss-move-scheduler` — the boss attack scheduler (`06` §10.2, §10.3;
 * `R-12.4`, `R-12.6`, `R-16.4`; L2, `15` §5 M4's T13).
 *
 * **The algorithm, verbatim from `06` §10.2.** *"`BossMoveScheduler` runs inside
 * `ACTIVE`: (1) On entering a phase (or after a move's recovery ends), build the
 * eligible move set: moves whose `cooldownS` are ready and whose
 * `[minRangeM, maxRangeM]` bracket the distance to the player. (2) Draw one by
 * `selectionWeight` in **ascending move id** using `STREAM_SIM` (R-16.4), so the
 * pick is reproducible. (3) Run windup → active → recovery. Frequencies scale by
 * the phase's `attackSpeedMult`, recovery by `recoveryMult` (R-12.4); enrage
 * additionally scales speed/interval/windups (R-12.7), with windups floored at
 * `BOSS_MIN_WINDUP_S` (R-12.7). (4) On `PHASE_TRANSITION`, the pending queue is
 * cleared (R-12.5)."*
 *
 * **Determinism is the property this module is judged on (`06` §10.3).** *"The
 * scheduler makes exactly one draw per move selection from `STREAM_SIM`, walks
 * candidate moves in ascending id, and has no wall-clock dependence (R-16.3)."*
 * Three consequences, each implemented below and each asserted by a test:
 * - **Exactly one draw.** An eligible set of size `k` consumes exactly one
 *   `nextFloat()`. A rejection-sampling loop would consume a variable number of
 *   draws and desynchronise every later consumer of the stream.
 * - **Ascending move id.** The candidate list is ordered by `id` before the
 *   weighted walk, so the pick does not depend on the authored array order.
 *   `R-16.4`: *"weighted-table draws walk in ascending id order."*
 * - **No clock.** Every timer is a tick count (`06` §10.3).
 */

import { secondsToTicks } from "@/core/time";
import type { Rng } from "@/core/rng";
import type { BossDef, BossMoveDef, BossPhaseDef } from "@/content/bosses";
import { moveWindows, phaseAt, type BossFsmState, type BossWorldView } from "./boss-fsm";

/**
 * One eligible candidate, as the weighted walk sees it: the move and the
 * ascending-id index it holds. Kept as a plain array of tuples rather than a
 * `Map` so the walk is an indexed loop with no iteration-order question at all
 * (`AGENTS.md` §4 forbids `Map`/object-key iteration for gameplay results).
 */
export interface MoveCandidate {
  /** The move. */
  readonly move: BossMoveDef;
  /** The move's authored index within its phase, for the cooldown table. */
  readonly moveIndex: number;
}

/**
 * `06` §10.2 step 1 — the eligible move set for the current distance.
 *
 * A move is eligible when **both** hold:
 * - its per-move cooldown has reached 0 (`cooldownS` ready), and
 * - its `[minRangeM, maxRangeM]` bracket contains the distance to the player.
 *
 * The returned array is sorted **ascending by move id** (`R-16.4`). The sort is
 * on string comparison of ids, which is a *selection ordering* and therefore
 * explicitly permitted — `R-16.4` requires it. (`AGENTS.md` §4 bans `Array.sort`
 * for gameplay-affecting results *derived from a transcendental's low bits*; an
 * id ordering is the opposite of that: it is the deterministic key the rule
 * mandates, and it is applied to a list of at most a handful of moves once per
 * selection, not on the per-tick hot path.)
 *
 * Allocates one array per selection. A selection happens on phase entry and after
 * each recovery — bounded by `BOSS_RECOVERY_DEFAULT_S` and the cooldown table —
 * and **not** once per tick, which is why `06` §10.3's "one draw per move
 * selection" is the cost model rather than a no-allocation constraint.
 */
export function eligibleMoves(
  phase: BossPhaseDef,
  distanceToPlayer: number,
  cooldowns: readonly number[],
): readonly MoveCandidate[] {
  const out: MoveCandidate[] = [];
  for (let i = 0; i < phase.moves.length; i += 1) {
    const move = phase.moves[i]!;
    const ready = (cooldowns[i] ?? 0) === 0;
    if (!ready) continue;
    if (distanceToPlayer < move.minRangeM) continue;
    if (distanceToPlayer > move.maxRangeM) continue;
    out.push({ move, moveIndex: i });
  }
  // R-16.4: walk ascending move id. Insertion sort by id, in place, so the
  // ordering key is the id alone and no secondary key can leak in.
  for (let i = 1; i < out.length; i += 1) {
    const candidate = out[i]!;
    let j = i - 1;
    while (j >= 0 && out[j]!.move.id > candidate.move.id) {
      out[j + 1] = out[j]!;
      j -= 1;
    }
    out[j + 1] = candidate;
  }
  return out;
}

/**
 * `06` §10.2 step 2 — draw one candidate by `selectionWeight` from the sim
 * stream, walking the candidates in their ascending-id order.
 *
 * The weighted walk is the standard prefix-sum scan: accumulate each candidate's
 * weight in order, and select the first whose running total exceeds `r × total`.
 * Because the input is ordered by id, the selection is a function of
 * `(candidates, r)` alone — no array index, no authored order.
 *
 * Returns `null` for an empty candidate list, which is the honest answer: there
 * is nothing to draw, and consuming a draw anyway would desynchronise the stream
 * (`R-16.4`'s reproducibility is a property of the *sequence* of draws).
 */
export function drawMove(candidates: readonly MoveCandidate[], rng: Rng): MoveCandidate | null {
  if (candidates.length === 0) return null;

  let total = 0;
  for (const candidate of candidates) total += candidate.move.selectionWeight;
  if (!(total > 0)) return null;

  // EXACTLY ONE DRAW (06 §10.3). This is the only `nextFloat` on this path.
  const roll = rng.nextFloat();
  const target = roll * total;

  let running = 0;
  for (const candidate of candidates) {
    running += candidate.move.selectionWeight;
    if (target < running) return candidate;
  }
  // A float roll strictly below `total` always selects above; the fallback
  // exists so a pathological `roll = 1.0` from a future stream implementation
  // degrades to the last candidate rather than returning null.
  return candidates[candidates.length - 1]!;
}

/** The result of one scheduler step: what was selected, and whether it fired. */
export interface SchedulerStep {
  /** Whether a new move was selected on this tick. */
  readonly selected: boolean;
  /** The selected move's id, or `null`. */
  readonly moveId: string | null;
  /** Whether the current move's active (damage) window is open this tick. */
  readonly activeNow: boolean;
  /** Whether the move's recovery ended on this tick (the next selection point). */
  readonly recoveryEnded: boolean;
  /**
   * `R-12.6` — whether the telegraph for the current move is visible this tick.
   * The indicator covers the **entire** wind-up, which is the binding half of
   * `06` §10.4.
   */
  readonly telegraphVisible: boolean;
}

/**
 * Advance the scheduler by `dtTicks` ticks inside `ACTIVE` (`06` §10.2).
 *
 * Called once per tick by `BossSystem` while the FSM is `ACTIVE`. The FSM owns
 * the top-level state; this owns the move window and the cooldown table. The two
 * are separate because `R-12.4`'s `attackSpeedMult` is a scheduling concern that
 * must be testable without driving the whole state machine.
 *
 * The selection point is "on entering a phase **or** after a move's recovery
 * ends" (`06` §10.2 step 1). Entering a phase is signalled by `movePhase ===
 * "none"` with no move in flight, which `stepBoss` produces on a transition.
 * `R-12.5`'s queue clear is therefore already reflected in the FSM state, and the
 * scheduler simply observes the empty queue.
 */
export function stepMoveScheduler(
  state: BossFsmState,
  world: BossWorldView,
  def: BossDef,
  rng: Rng,
  dtTicks: number,
): SchedulerStep {
  let selected = false;
  let activeNow = false;
  let recoveryEnded = false;

  const phase = phaseAt(def, state.phaseIndex);
  if (phase === undefined || dtTicks <= 0) {
    return {
      selected: false,
      moveId: state.currentMoveId,
      activeNow: false,
      recoveryEnded: false,
      telegraphVisible: false,
    };
  }

  // Drain the current window. `stepBoss` also drains `moveTicksLeft`; draining
  // here as well would double-count, so the scheduler reads the FSM's count and
  // performs the phase *transitions* between windows.
  if (state.movePhase === "none") {
    // Selection point: phase entry, or the tick after a recovery ended.
    const candidates = eligibleMoves(phase, world.distanceToPlayer, state.moveCooldowns);
    const picked = drawMove(candidates, rng);
    if (picked !== null) {
      const windows = moveWindows(phase, picked.move, state.enraged);
      state.currentMoveId = picked.move.id;
      state.movePhase = "windup";
      state.moveTicksTotal = windows.windupTicks;
      state.moveTicksLeft = windows.windupTicks;
      state.telegraphEmitted = false;
      selected = true;

      // 06 §10.3 / R-16.5: retain the draw's output on the hashed state, so a
      // replay's move sequence is part of what the digest covers. Appended on a
      // selection only (bounded by the cooldown table), never per tick.
      state.selectedMoves = [...state.selectedMoves, picked.move.id];

      // The selected move's cooldown starts when the move *begins*, so it is
      // ready again the authored interval after selection. Storing it in a
      // fresh array keeps the cooldown table immutable-by-replacement, which
      // makes the state safe to hash and to snapshot.
      const next: number[] = [];
      for (let i = 0; i < state.moveCooldowns.length; i += 1) {
        next.push(state.moveCooldowns[i] ?? 0);
      }
      next[picked.moveIndex] = secondsToTicks(picked.move.cooldownS);
      state.moveCooldowns = next;
    }
    // Whatever happened, the atom this tick is "no active window yet".
    return {
      selected,
      moveId: state.currentMoveId,
      activeNow: false,
      recoveryEnded: false,
      // 06 §10.4 / R-12.6: the telegraph appears at wind-up start, which is the
      // *next* tick's window — not the selection tick.
      telegraphVisible: false,
    };
  }

  if (state.moveTicksLeft > 0) {
    // Still inside the current window.
    const windows = currentWindows(phase, state);
    activeNow = state.movePhase === "active";
    return {
      selected: false,
      moveId: state.currentMoveId,
      activeNow,
      recoveryEnded: false,
      // R-12.6: visible for the ENTIRE wind-up (`06` §10.4, binding).
      telegraphVisible: state.movePhase === "windup" && windows.windupTicks > 0,
    };
  }

  // The current window has expired: advance windup → active → recovery → none.
  const windows = currentWindows(phase, state);
  if (state.movePhase === "windup") {
    state.movePhase = "active";
    state.moveTicksTotal = windows.activeTicks;
    state.moveTicksLeft = windows.activeTicks;
    activeNow = true;
  } else if (state.movePhase === "active") {
    state.movePhase = "recovery";
    state.moveTicksTotal = windows.recoveryTicks;
    state.moveTicksLeft = windows.recoveryTicks;
  } else if (state.movePhase === "recovery") {
    state.movePhase = "none";
    state.moveTicksTotal = 0;
    state.currentMoveId = null;
    state.telegraphEmitted = false;
    recoveryEnded = true;
  }

  return {
    selected: false,
    moveId: state.currentMoveId,
    activeNow,
    recoveryEnded,
    telegraphVisible: false,
  };
}

/**
 * The window durations for the move currently in flight. Recomputed from the
 * phase and the move (rather than stored) so `R-12.7`'s enrage cannot leave a
 * stale pre-enrage window in the state: a move selected before enrage and
 * advanced after it uses the enrage-adjusted windows, which is what "enrage
 * mutates windups monotonically" means in practice.
 */
function currentWindows(
  phase: BossPhaseDef,
  state: BossFsmState,
): { windupTicks: number; activeTicks: number; recoveryTicks: number } {
  for (const move of phase.moves) {
    if (move.id === state.currentMoveId) {
      return moveWindows(phase, move, state.enraged);
    }
  }
  return { windupTicks: 0, activeTicks: 0, recoveryTicks: 0 };
}
