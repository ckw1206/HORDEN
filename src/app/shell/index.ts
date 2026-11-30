// `app/shell` module barrel (10-modules.md §4.1). Re-exports by name only.
export { browserShellDeps, mountApp } from "./app-shell";
export type { AppHandle, AppShellDeps } from "./app-shell";
export {
  createAppController,
  NOTICE_CREATURE_UNAVAILABLE,
  NOTICE_KEY_RUN_START_FLOOR,
} from "./app-controller";
export type { AppController, AppControllerDeps, AppSave } from "./app-controller";
export { createInputRelay, relayInputFactory } from "./input-relay";
export type { InputRelay } from "./input-relay";
export { mountNotices } from "./notices";
export type { NoticeOptions, Notices } from "./notices";
