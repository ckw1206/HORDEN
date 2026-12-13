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

// Co-op transport and lobby (D2): peers, signalling, lobby client.
export {
  Emitter,
  asBroadcastTransport,
  type PeerId,
  type PeerState,
  type PeerTransport,
  type Unsubscribe,
} from "./peer-transport";
export { PeerLoopbackNetwork, PERFECT_LINK, seededRandom, type LinkProfile } from "./loopback";
export {
  MemorySignalingHub,
  isSignalPayload,
  type SignalMessage,
  type SignalPayload,
  type SignalingChannel,
} from "./signaling";
export {
  WebRtcTransport,
  type RtcChannelLike,
  type RtcConnectionLike,
  type WebRtcTransportOptions,
} from "./webrtc-transport";
export {
  isRelayCandidate,
  parseIceConfig,
  relayRtcConfiguration,
  stripNonRelayCandidates,
  type IceConfig,
  type IceResult,
  type IceServer,
  type RelayFailure,
} from "./ice";
export {
  CODE_ALPHABET,
  MemoryLobbyServer,
  formatCode,
  normalizeCode,
  type CreateLobbyArgs,
  type JoinLobbyArgs,
  type LobbyClient,
  type LobbyDifficulty,
  type LobbyFailure,
  type LobbyInfo,
  type LobbyMember,
  type LobbyMode,
  type LobbyResult,
  type LobbySnapshot,
  type LobbyStatus,
} from "./lobby-client";
export {
  LOBBY_HEARTBEAT_MS,
  LOBBY_POLL_MS,
  createSupabaseCoop,
  parseSnapshot,
  type CoopBackend,
} from "./supabase-coop";
