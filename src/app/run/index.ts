// `app/run` module barrel (10-modules.md §4.1): the run's composition root and the pieces it
// is built from. Re-exports by name only.
export { createGame } from "./game";
export { createRunDriver } from "./run-driver";
export { createHitFlashSink } from "./hit-flash-sink";
export type { HitFlashSink } from "./hit-flash-sink";
export type { RunDriver, RunDriverDeps } from "./run-driver";
export type { Game, GameDeps } from "./game";
export { browserGameDeps, startGame } from "./start-game";
export { START_FAILURE_MESSAGE, showStartFailure } from "./start-failure";
export { P1_RUN_SETUP, createRunSim, loadRunContent } from "./create-run-sim";
export type { SeededRunSetup } from "./create-run-sim";
export { createRunUiBridge } from "./run-ui-bridge";
export type { BridgeHost } from "./run-ui-bridge";
export { newRunSeed } from "./run-seed";
export { copyProjection } from "./projection-copy";
export { PAUSE_NOTICE_STRINGS, mountPauseNotice } from "./pause-notice";
export type { PauseNotice } from "./pause-notice";
