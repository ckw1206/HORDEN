// `ui` layer barrel (10-modules.md §4.1, L5). UI reads a view-model store fed from the
// throttled projection, never the sim directly (IR-5; the sole carve-out is
// `ui/sim-bridge`, IR-5a). The in-run UI (HUD, level-up overlay, results screen) is
// mounted through `mountRunUi`; `ui/debug` keeps its own barrel.
export {
  EMPTY_REACTIONS,
  MINIMAP_ENEMY_PINS_MAX,
  MINIMAP_MARK_PINS_MAX,
  MINIMAP_PUBLISH_S,
  MINIMAP_RIM_PCT,
  minimapPoint,
  quantizeAngleDeg,
  quantizePct,
  sameMinimap,
  THREAT_ARROW_MAX,
  THREAT_ARROW_PUBLISH_S,
  createRunTally,
  createRunUiStore,
  hurtStrength,
  quantizeBearingDeg,
  threatBearingDeg,
  threatIsOffScreen,
} from "./store";
export type {
  HudReactions,
  MinimapBounds,
  MinimapPin,
  MinimapPinKind,
  MinimapView,
  PresentationHold,
  RunUiSeed,
  RunUiState,
  RunUiStore,
  ThreatArrow,
} from "./store";
export {
  HUB_TOPBAR_HEIGHT_PX,
  mountRunUi,
  refusesRunStart,
  runStartFloorNotice,
  VIEWPORT_FLOOR_H_PX,
  VIEWPORT_FLOOR_W_PX,
} from "./root";
export type { MountRunUiOptions, RunUiHandle, ViewportSize } from "./root";
