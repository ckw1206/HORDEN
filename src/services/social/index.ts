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
export {
  CHAT_MAX_LENGTH,
  MemoryChatServer,
  cleanChatBody,
  type ChatClient,
  type ChatFailure,
  type ChatMessage,
  type ChatResult,
  type MemoryChatOptions,
  type ReportReason,
} from "./chat-client";
export { CHAT_POLL_MS, createSupabaseChat, parseMessages } from "./supabase-chat";
export type { FriendChatClient, SystemNotice, UnreadEntry } from "./friend-chat";
export { createSupabaseFriendChat, parseNotices, parseUnread } from "./supabase-friend-chat";
