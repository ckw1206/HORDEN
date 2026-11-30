// `ui/root` barrel (10-modules.md §4.1). Re-exports by name only.
export { RunUiRoot, mountRunUi } from "./run-ui-root";
export type { MountRunUiOptions, RunUiHandle } from "./run-ui-root";
export { RUN_UI_CSS } from "./run-ui-css";
// The UI v2 kit, re-exported for `ui/shell` and `app`. Modules that `ui/root` itself mounts
// (hud, overlays, settings, store) import `../root/kit` instead, to keep the graph acyclic.
export {
  Confirm,
  DEFAULT_LOCALE,
  defineCatalog,
  formatClock,
  formatNumber,
  isLocale,
  LaterShelf,
  LocaleMenu,
  LOCALES,
  Notice,
  resolveStrings,
  setMissingKeyFlag,
  Toast,
  Tooltip,
  WINDOW_CSS,
} from "./kit";
export type { Catalog, LaterItem, Locale, Strings } from "./kit";
export {
  buildUiCustomProperties,
  HUB_TOPBAR_HEIGHT_PX,
  refusesRunStart,
  UI_FONT_STACKS,
  UI_SAFE_MARGIN_PX,
  UI_SPACE,
  UI_TYPE_SIZES,
  VIEWPORT_FLOOR_H_PX,
  VIEWPORT_FLOOR_W_PX,
} from "./ui-tokens";
export type { ViewportSize } from "./ui-tokens";
export { RUN_START_FLOOR_CATALOG, runStartFloorNotice } from "./run-start-floor-strings";
