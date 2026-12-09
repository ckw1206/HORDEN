// `sim` layer barrel (10-modules.md §3.1, §4.1). The single sim
// surface: `render` (IR-4) and `ui/sim-bridge` (IR-5a) may reach sim only through
// this file, and only for the read-only snapshot/projection types.
//
// The surface is `createSim`, `stepSimulation`, `RenderSnapshot`
// and `UiProjection`. `RenderSnapshot`/`UiProjection` are L0 types the sim merely
// re-exposes; they are declared in `core/contracts` and imported downward, never
// redeclared (AGENTS.md §3). `createSim`/`stepSimulation` come from
// `sim/bootstrap`. The construction types (`Sim`, `SimDeps`, `RunConfig`,
// `World`) are exported because they appear in those signatures and a caller
// cannot name the entry points without them (`10` §4.3).
//
// A barrel re-exports by name only — never `export *` (`10` §4.1) — and carries
// no logic.
export { bootstrapSim, createSim } from "./bootstrap";
export { stepSimulation } from "./step";
// R-8.3's arc reach, for the arcs drawn between shocked bodies (R-30.10).
export { SHOCK_ARC_RANGE_M } from "./combat";
// The level-up outcome handler, for the dev admin overlay's skill grant (`DECISIONS.md` D-541).
export { applyLevelUpSelection } from "./systems/level-up-system";
export { setRunTimeS } from "./systems/run-timer";
// The render-snapshot producer (`02` §9.1, §3.1; `15` §11.3). `render` (L4) reads
// the snapshot it publishes; the harness's driver calls it after a tick batch.
export { publishRenderSnapshot } from "./snapshot";
// The UI-projection producer (`02` §9.2). `app` calls the throttled entry at most
// once per frame and pushes the filled projection into the UI store.
export {
  UI_HEARTBEAT_TICKS,
  createUiProjection,
  publishUiProjection,
  publishUiProjectionIfDue,
} from "./snapshot";
export type {
  ComponentStores,
  DeferredQueues,
  EntityHandles,
  PoolRegistry,
  RunConfig,
  RunState,
  Sim,
  SimDeps,
  SpawnBudgetState,
  SpatialHash,
  World,
} from "./bootstrap";
export type {
  RenderSnapshot,
  SnapshotReader,
  UiProjection,
  UiProjectionReader,
} from "@/core/contracts";
export type { RunResult } from "./progression/run-result";
