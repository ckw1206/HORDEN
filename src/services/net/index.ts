// `services/net` — co-op lockstep groundwork (D1). Pure: no sim, no DOM, no clock.
export {
  MAX_COOP_PLAYERS,
  canonicalInput,
  decodeMessage,
  encodeMessage,
  neutralInput,
  type NetMessage,
} from "./codec";
export {
  LockstepSession,
  MAX_INPUT_DELAY,
  MIN_INPUT_DELAY,
  suggestInputDelay,
  type DesyncReport,
  type LockstepOptions,
  type LockstepStatus,
  type TickResult,
} from "./lockstep";
export {
  createLoopbackNetwork,
  type LoopbackNetwork,
  type LoopbackOptions,
  type Transport,
} from "./transport";
