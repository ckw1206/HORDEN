// `src/ui/settings` module barrel. Re-exports only, by name, never `export *` (`10` §4.1).
export { SettingsPanel, SettingsPanelView, subscribeSectionStep } from "./settings-panel";
export type { SettingsPanelProps, SettingsPanelViewProps } from "./settings-panel";
export { SETTINGS_CSS } from "./settings-css";
export { NOT_IN_PHASE, SETTINGS_CATALOG, settingsStrings } from "./settings-strings";
export type { SettingsStrings } from "./settings-strings";
export {
  appliedUiScale,
  CAM_SENSITIVITY_RANGE,
  clampSensitivity,
  createSettingsActions,
  DIFFICULTY_CHOICES,
  LATER_ROWS,
  PROGRESS_IDLE,
  progressControls,
  SETTINGS_SECTIONS,
  stepChoice,
  UI_SCALE_CHOICES,
  UI_SCALE_MIN_HEIGHT,
} from "./settings-view";
export type {
  LaterRow,
  ProgressControls,
  ProgressState,
  ResetProgressFailure,
  SettingsActions,
  SettingsPort,
  SettingsSection,
} from "./settings-view";
export {
  CONTROL_BINDINGS,
  CONTROLS_CATALOG,
  CONTROLS_STRINGS,
  controlBindings,
  controlsStrings,
} from "./controls-data";
export type { ControlBinding, ControlsStrings } from "./controls-data";
export { ControlsList } from "./controls-list";
export {
  CloudConflictDialog,
  CloudRows,
  StartCloudEntry,
  privacyHref,
  termsHref,
} from "./cloud-panel";
export { CLOUD_CATALOG, cloudStrings } from "./cloud-strings";
export type { CloudStrings } from "./cloud-strings";
export { CLOUD_IDLE_STATE } from "./cloud-view";
export type {
  CloudChoice,
  CloudConflictSide,
  CloudConflictView,
  CloudFact,
  CloudFactKey,
  CloudMessage,
  CloudPort,
  CloudSyncStatus,
  CloudUiState,
} from "./cloud-view";
