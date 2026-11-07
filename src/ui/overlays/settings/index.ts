// `src/ui/overlays/settings` module barrel. Re-exports only, by name, never `export *` (`10` §4.1).
export { CONTROL_BINDINGS, CONTROLS_STRINGS } from "./controls-data";
export type { ControlBinding } from "./controls-data";
export { ControlsList } from "./controls-list";
export { SETTINGS_OVERLAY_STRINGS, SettingsOverlay } from "./settings-overlay";
export type { SettingsOverlayProps } from "./settings-overlay";
