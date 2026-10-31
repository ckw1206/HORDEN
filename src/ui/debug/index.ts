// `ui/debug` barrel (10-modules.md §4.1). Re-exports by name only — never
// `export *`. The dev overlay's DOM render path and its view-model live here
// (15-roadmap.md §3.2, §5 M1 T9). L5; imports no `sim` module (IR-5).
export {
  DEV_OVERLAY_MARKER,
  DEV_OVERLAY_PARAM,
  renderDebugOverlay,
  type DebugDomRoot,
  type DebugOverlayElement,
} from "./overlay";
export {
  firstDivergence,
  hex64,
  type DebugEntityCount,
  type DebugHashDiff,
  type DebugHashedField,
  type DebugHost,
  type DebugPoolCount,
  type DebugStreamState,
  type DebugSystemTiming,
  type DebugViewModel,
} from "./debug-view-model";
