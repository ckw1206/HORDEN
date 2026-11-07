// `app/hub` module barrel (10-modules.md §4.1). Re-exports by name only.
export { createHubPort, toProfileReadModel } from "./hub-port";
export type { HubPortDeps, HubPortSave } from "./hub-port";
