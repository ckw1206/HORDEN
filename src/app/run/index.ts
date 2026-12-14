// `app/run` module barrel (10-modules.md §4.1): the run's composition root and the pieces it
// is built from. Re-exports by name only.
export { createRunDriver, MODELS_LOAD_WAIT_MS } from "./run-driver";
export type { RunScenario } from "./run-driver";
export { createStressScenario, stressSceneRequested, STRESS_SETUP } from "./stress-scene";
export { createRunAudio } from "./audio-sink";
export type { AudioEngine, AudioPort, RunAudio } from "./audio-sink";
export { createHitFlashSink } from "./hit-flash-sink";
export type { HitFlashSink } from "./hit-flash-sink";
export type { RunDriver, RunDriverDeps } from "./run-driver";
export { createRunLifecycle } from "./run-lifecycle";
export type { RecordedRun, RunLifecycle, RunLifecycleDeps } from "./run-lifecycle";
export { createRunSurface } from "./run-surface";
export type { RunSurface, RunSurfaceUi } from "./run-surface";
export { foldCharacterRank, NOTICE_KEEP_FAILED, NOTICE_RANK_NOT_SAVED } from "./run-settlement";
export type { RunSaveSeam } from "./run-settlement";
export { START_FAILURE_MESSAGE } from "./start-failure";
export { P1_RUN_SETUP, RunStartRefusedError, createRunSim, loadRunContent } from "./create-run-sim";
export type { RunBuildOptions, SeededRunSetup } from "./create-run-sim";
export { createRunUiBridge } from "./run-ui-bridge";
export type { BridgeHost } from "./run-ui-bridge";
export { newRunSeed } from "./run-seed";
export { copyProjection } from "./projection-copy";
export { equippedGearFor } from "./equipped-gear";
export { currentRunDevTap, installRunDevTap } from "./run-dev-tap";
export type { RunDevHandle, RunDevTap } from "./run-dev-tap";
export {
  isRunModified,
  NOTICE_MODIFIED_RUN,
  setRunModified,
  subscribeRunModified,
} from "./run-modified";
export { createMinimapProjector, regionBounds } from "./minimap";
export type { MinimapProjector } from "./minimap";
