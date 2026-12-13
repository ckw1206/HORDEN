/**
 * `sim/step` — the public fixed-timestep advance (`02` §2.1/§3.1, R-14.12) and
 * the one place the registered systems are driven from (`02` §5, charter §2.4).
 *
 * It exists as its own module rather than in `sim/bootstrap` because driving the
 * systems requires the `REGISTRY` **value** from `sim/systems/registry`, and
 * `sim/bootstrap` must not import `sim/systems` (importing the registry
 * would close the `bootstrap → registry → systems → bootstrap` cycle `IR-8`
 * (`10` §5) forbids). This module sits above both: it imports `type Sim` from `bootstrap`
 * and `REGISTRY` from `systems/registry`, and nothing imports it but the
 * `sim/index` barrel — acyclic by construction.
 *
 * `bootstrap` builds the world; `step` advances it. The public surface
 * (`sim/index`) re-exports both, so callers still import `stepSimulation` from
 * `@/sim` (`10` §4.1).
 */

import type { InputFrame } from "@/core/input";
import type { Sim } from "./bootstrap";
import { REGISTRY } from "./systems/registry";
import { inLevelUpGrace, runTimerAdvances, schedulingPhase } from "./systems/system-def";

// Re-exported so the run-timer predicate keeps its public path (`sim/step`)
// although it lives in the `system-def` leaf. The predicate's production caller
// is the registered `RunTimer` system, not this module — the
// re-export serves the existing consumers (`tests/unit/sim/step-seam`,
// `tests/unit/session/**`) and is not a second implementation.
export { runTimerAdvances };

/**
 * Advance the sim by `dtTicks` **whole ticks** (charter §2.6, `02` §2.1,
 * R-14.12). `dtTicks` is a tick count, never seconds; the fractional accumulator
 * is L3's and is not sim state (`02` §3.1). A `dtTicks` of 0 is a no-op. A
 * fractional or negative count is rejected rather than rounded, so a caller that
 * passed seconds where ticks are required fails loudly instead of drifting.
 *
 * One tick advances the tick counter, advances the run timer in live phases
 * (R-1.15), latches the frame (R-14.6) and runs the registered systems once
 * (R-2.11) through `REGISTRY.run`, on the same latched `input` for every tick in
 * the batch and the world's live phase (R-14.3) — never a hard-coded phase — so
 * each system's `phaseMask` governs.
 */
export function stepSimulation(
  sim: Sim,
  dtTicks: number,
  input: InputFrame,
  coInputs: readonly InputFrame[] = NO_CO_INPUTS,
): void {
  if (!Number.isInteger(dtTicks) || dtTicks < 0) {
    throw new RangeError(
      `stepSimulation: dtTicks must be a whole non-negative tick count, got ${dtTicks}`,
    );
  }
  if (dtTicks === 0) return;

  const { world } = sim;
  world.input = input;
  sim.coInputs = coInputs;

  for (let i = 0; i < dtTicks; i += 1) {
    world.tick += 1;
    // R-2.11: the registered systems run once per tick, in registry order, on
    // the latched frame and the world's live phase (R-14.3).
    //
    // `runTimeS` is advanced by the registered `RunTimer` (order 50), **not
    // here**. An inline `world.run.runTimeS += 1 / TICKS_PER_SECOND` would be a
    // second writer of a field `R-1.15` gives one owner, and it would be invisible
    // to the `R-14.3` phase matrix: the scheduler could not freeze it. `RunTimer`
    // sits at order 50 — below every gameplay row — so the clock still advances
    // before any system reads it.
    // R-14.4: the level-up grace ticks run as RUN_ACTIVE with the input withheld.
    REGISTRY.run(sim, inLevelUpGrace(sim) ? graceInput(input) : input, schedulingPhase(sim));
  }
}

/** A solo run's co-op inputs: none. */
const NO_CO_INPUTS: readonly InputFrame[] = [];

/** Reused by {@link graceInput}; written in full on every grace tick. */
const graceFrame: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

/**
 * `R-14.4` — the frame a grace tick runs on: no movement, no held or pressed
 * buttons. The aim and `seq` are carried over, so the camera is not snapped and a
 * press latched during grace is consumed by grace (R-18.2) rather than replayed.
 */
function graceInput(input: InputFrame): InputFrame {
  graceFrame.move.x = 0;
  graceFrame.move.y = 0;
  graceFrame.aimYaw = input.aimYaw;
  graceFrame.aimPitch = input.aimPitch;
  graceFrame.buttons = 0;
  graceFrame.pressed = 0;
  graceFrame.seq = input.seq;
  return graceFrame;
}
