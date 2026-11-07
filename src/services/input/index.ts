// `services/input` module barrel (10-modules.md §4.1). The input service's public
// surface: the per-frame `InputFrame` producer. Re-exports by name only (§4.1) and
// carries no logic.
export type { CreateInputService, InputService, InputServiceDeps } from "./types";
