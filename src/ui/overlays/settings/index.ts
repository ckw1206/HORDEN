// `src/ui/overlays/settings` module barrel. Re-exports only, by name, never `export *` (`10` §4.1).
// The Controls list lives in `ui/settings`, the panel it belongs to; it is re-exported here.
export { CONTROL_BINDINGS, CONTROLS_STRINGS, ControlsList } from "../../settings";
export type { ControlBinding } from "../../settings";
export {
  SETTINGS_OVERLAY_CATALOG,
  SETTINGS_OVERLAY_STRINGS,
  SettingsOverlay,
} from "./settings-overlay";
export type { SettingsOverlayProps } from "./settings-overlay";
