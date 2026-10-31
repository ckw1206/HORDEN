/**
 * `services/clock` — the L3 fixed-timestep driver (10-modules.md §3.1). Public
 * surface is the loop factory and its types; internals stay internal.
 */
export type {
  SessionControl,
  SimLoop,
  SimLoopOptions,
  SimLoopStep,
  SimLoopStepInput,
} from "@/services/clock/sim-loop";
export {
  MAX_SUB_STEPS,
  TICK_DURATION,
  createSessionControl,
  createSimLoop,
} from "@/services/clock/sim-loop";
