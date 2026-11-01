// `sim/session` module barrel (`10-modules.md` §4.1: a module's entrypoint is
// the `index.ts` at its directory root; `no-deep-import-into-sim` requires a
// cross-module import to terminate here). Re-exports by name only, never
// `export *` (§4.1), and carries no logic.
//
// The module is `sim/session` and the canonical file is `session-fsm.ts`
// (`10` §3.3 resolution C2: `sim/run` never exists). `10` §3.2's public-exports
// column for this row is exactly `SessionFsm`, `SessionPhase`; everything else
// here is the supporting vocabulary those two cannot be used without — the
// transition table a caller inspects, the refusal type `tryTransition` returns,
// and the world-binding seam (`10` §4.3: a type named in an exported signature
// must itself be exported, or the signature cannot be named by a consumer).

// `SessionPhase` is re-exported from its owner (`core/content-enums`), never
// redeclared here — `AGENTS.md` §1's one-owner rule, and the defect class this
// milestone has hit four times.
export type { SessionPhase } from "./session-fsm";

export {
  LEGAL_TRANSITIONS,
  MIN_RUN_TICKS,
  RUN_TIME_ADVANCING_PHASES,
  SESSION_PHASES,
  RunTimer,
  SessionFsm,
  createWorldSessionFsm,
  illegalTransitionError,
  isLegalTransition,
  legalExits,
  refuseTransition,
  runTimeAdvances,
} from "./session-fsm";

export type { SessionWorldAccess, TransitionRefusal, WorldSessionFsm } from "./session-fsm";

// M6 B3 — the run's terminal transition (`R-1.11`, `R-1.12`, `R-7.8`, `R-1.14`).
// This module owns the **decision**; `sim/systems/run-termination-system` is the
// registered SystemDef that composes it with `sim/progression`'s payload builder.
// The split is deliberate and load-bearing: `10:420` gives `sim/session` a
// dependency set that excludes `sim/progression`, and importing it here would
// close the `IR-8` cycle `sim/session → sim/progression → sim/bootstrap →
// sim/session` (measured by `tests/architecture/layers.test.ts`).
export {
  PLAYER_DEATH_LOCKOUT_TICKS,
  createTerminationScratch,
  endRunManually,
  playerDeathTick,
  playerIsDead,
  stepRunTermination,
  survivalHasNoVictory,
} from "./run-termination";
export type {
  DeathLatch,
  RunResultBuilder,
  RunWorld,
  TerminationHost,
  TerminationOutcome,
  TerminationScratch,
} from "./run-termination";
