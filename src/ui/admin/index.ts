// `ui/admin` barrel (`DECISIONS.md` D-541): the dev admin overlay's panel and its view-model types.
// Re-exports by name only. Not re-exported by `@/ui`, so a production page never reaches it.
export { AdminOverlay, AdminView } from "./admin-panel";
export type { AdminSource } from "./admin-panel";
export { groupTunables, matchesQuery } from "./filter";
export type { TunableGroupView } from "./filter";
export { ADMIN_OVERLAY_MARKER, ADMIN_TOGGLE_CODE, ADMIN_TOGGLE_LABEL } from "./types";
export type {
  AdminActions,
  AdminViewModel,
  DiffView,
  FlagsView,
  NextRunView,
  PresetView,
  ReadoutView,
  ToggleKind,
  ToggleView,
  TunableView,
} from "./types";
