// `sim` layer barrel (10-modules.md §3.2's `sim/index` row, §4.1). The single sim
// surface: `render` (IR-4) and `ui/sim-bridge` (IR-5a) may reach sim only through
// this file, and only for the read-only snapshot/projection types.
//
// The public-exports column lists `createSim`, `stepSimulation`, `RenderSnapshot`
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
