/**
 * `sim/stage` — the stage subtree barrel (`10` §3.1's `sim/stage`,
 * `07` §8–§11, `01` R-1.9/R-1.10/R-13.4/R-13.5/R-13.6). L2.
 *
 * **What this module owns.** The world-progression state machine of a run:
 * `07` §8's ten states and their transitions, the portal's spawn and charge
 * (`R-1.9`, `R-13.4`), the between-region transition and its preserved/reset
 * contract (`R-13.5`, `R-1.10`), and the final-boss trigger radius (`R-13.6`).
 *
 * **What it does not own, and must not grow.** The *session* FSM (`R-1.14`) is
 * `sim/session`'s; the wave *spawn throttle* (`R-11.17`) is
 * `sim/spawn/wave-controller`'s; the boss FSM is `sim/boss`'s; entity teardown is
 * `sim/ecs/lifecycle`'s. This module reads and returns; it does not reach into a
 * sibling's state (`10` §10, `AGENTS.md` §3).
 *
 * **The registered system is elsewhere.** `sim/systems/stage-system` holds
 * the `SystemDef` that drives this subtree and `sim/systems/registry` the table
 * that lists it (`10` §8 R6). This barrel exports the logic only, which keeps the registry a
 * single owner of the system list.
 *
 * **Barrel discipline (`10` §4.1).** Re-exports by name only, never `export *`;
 * no logic, no constants, no side effects — only `export` statements. A caller
 * writes `import { createStageFsm } from "@/sim/stage"`, never a leaf file (IA-1).
 */

// --- `07` §8 / §8.1–8.2 — the state machine (`R-1.5`, `R-1.6`, `R-1.10`, `R-1.12`).
export {
  ESSENCE_REGION_CLEAR,
  INTER_WAVE_PAUSE_TICKS,
  KIND_BEARS_PORTAL,
  KIND_HAS_GATE,
  PORTAL_CHARGE_TICKS,
  PORTAL_HOLD_TICKS,
  PORTAL_TOTAL_TICKS,
  REGION_CLEAR_AWARD_COUNT,
  STAGE_STATES,
  SURVIVAL_REACHABLE_STATES,
  WAVE_DURATION_TICKS,
  WAVES_PER_WAVE_REGION,
  createStageFsm,
  grantRegionClearAward,
  isRunComplete,
  regionCompleteExit,
  regionIdAt,
  regionRunsGate,
  shouldSpawnPortal,
  stepStageClock,
  stepWaveClock,
} from "./stage-fsm";
export type { StageFsm, StageState } from "./stage-fsm";

// --- `R-1.9` / `R-13.4` — the portal (`07` §9).
export {
  PORTAL_ACTIVATION_RADIUS_M,
  PORTAL_ACTIVATION_RADIUS_SQ,
  PORTAL_CHARGE_TICKS_REQUIRED,
  cancelPortalCharge,
  createPortalTickResult,
  isWithinPortalRadius,
  placePortal,
  portalAnchorsFor,
  portalChargeTicks,
  spawnPortal,
  tickPortal,
} from "./portal";
export type { PortalSignal, PortalState, PortalTickResult } from "./portal";

// --- `R-13.5` / `R-1.10` — the between-region transition (`07` §10).
export {
  BOSS_TRIGGER_RADIUS_M,
  PRESERVED_ACROSS_BOUNDARY,
  RESET_AT_BOUNDARY,
  TRANSITION_SESSION_PHASE,
  bossTriggerRadiusFor,
  loadRegion,
  regionDifficultyStep,
  regionScopedReset,
  tearDownRegion,
  transitionRegion,
} from "./transition";
export type { TransitionEvent, TransitionOutcome } from "./transition";

// --- `R-13.6` — the final-boss gate (`07` §8.1's `FINAL_REGION` row).
export {
  createFinalGateResult,
  hasPassedTriggerRadius,
  tickFinalGate,
  triggerRadiusFor,
} from "./final-boss-gate";
export type { FinalGateResult } from "./final-boss-gate";
