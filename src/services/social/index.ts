// `services/social` — friends and presence (`docs/design/26-social-friends-party-chat.md`). Pure client
// interface, an in-memory double for tests, and the Supabase adapter.
export {
  MemorySocialServer,
  PRESENCE_TTL_MS,
  formatFriendCode,
  normalizeFriendCode,
  type BlockEntry,
  type FriendEntry,
  type InviteEntry,
  type MemoryLobby,
  type PresenceStatus,
  type RequestEntry,
  type SocialClient,
  type SocialFailure,
  type SocialLists,
  type SocialProfile,
  type SocialResult,
  type Unsubscribe,
} from "./social-client";
export {
  SOCIAL_HEARTBEAT_MS,
  SOCIAL_POLL_MS,
  createSupabaseSocial,
  parseLists,
} from "./supabase-social";
