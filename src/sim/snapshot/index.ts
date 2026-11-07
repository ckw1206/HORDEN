// `sim/snapshot` module barrel (10-modules.md §4.1: a module's entrypoint is the
// `index.ts` at its directory root; the publish path of `15` §11.3 /
// `02` §9.1). Re-exports by name only, never `export *` (§4.1), and carries no
// logic. `RenderSnapshot` and `UiProjection` themselves are L0 (`core/contracts`);
// the sim re-exposes them through `sim/index`, never here.
export { publishRenderSnapshot } from "./publish-render-snapshot";
export { renderSnapshotState, type RenderSnapshotState } from "./publish-render-snapshot";
// The UI-projection producer (`02` §9.2): the unconditional fill, the throttled
// entry and the neutral-projection factory the caller owns the result of.
export {
  UI_HEARTBEAT_TICKS,
  createUiProjection,
  publishUiProjection,
  publishUiProjectionIfDue,
} from "./ui-projection";
