// `sim/snapshot` module barrel (10-modules.md §4.1: a module's entrypoint is the
// `index.ts` at its directory root; the publish path of `15` §11.3 /
// `02` §9.1). Re-exports by name only, never `export *` (§4.1), and carries no
// logic. `RenderSnapshot` itself is L0 (`core/contracts`); the sim re-exposes it
// through `sim/index`, never here.
export { publishRenderSnapshot } from "./publish-render-snapshot";
export {
  renderSnapshotState,
  createSnapshotState,
  DEFAULT_SNAPSHOT_CAPACITY,
  LANES_PER_ENTITY,
  type RenderSnapshotState,
} from "./publish-render-snapshot";
