// `app/dev/admin` barrel (`DECISIONS.md` D-541): the dev-only admin overlay. Dev only; reached
// through a dynamic import behind `import.meta.env.DEV` in `app/main.tsx`.
export { installAdminOverlay } from "./mount";
export type { AdminInstall } from "./mount";
export { createAdminHost } from "./host";
export type { AdminHost, AdminTestState } from "./host";
export { TUNABLES, tunableById } from "./tunables";
export type { Tunable, TunableEffect, TunableGroup, TunableKind } from "./tunables";
export {
  applyOverrides,
  createOverrideStore,
  diffRows,
  emptyOverrideState,
  hasActiveOverrides,
  restoreDefaults,
} from "./overrides";
export type { OverrideState, OverrideStore } from "./overrides";
export { exportPreset, importPreset, PRESET_SCHEMA, PRESET_VERSION } from "./presets";
export type { PresetFile } from "./presets";
export { executeCommand } from "./commands";
export type { DebugCommand } from "./commands";
export { clampEnemySpawn, clampLevelGrant, clampTunable } from "./caps";
