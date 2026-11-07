// `src/ui/settings` module barrel. Re-exports only, by name, never `export *` (`10` §4.1).
export { SettingsPanel, SettingsPanelView } from "./settings-panel";
export type { SettingsPanelProps, SettingsPanelViewProps } from "./settings-panel";
export { SETTINGS_CSS } from "./settings-css";
export { SETTINGS_STRINGS, NOT_IN_PHASE } from "./settings-strings";
export {
  CAM_SENSITIVITY_RANGE,
  clampSensitivity,
  createSettingsActions,
  DIFFICULTY_CHOICES,
  DISABLED_ROWS,
  UI_SCALE_CHOICES,
} from "./settings-view";
export type { DisabledRow, SettingsActions, SettingsPort } from "./settings-view";
