/**
 * `services/social/friend-chat` — messages between friends and the owner's notices
 * (`backend/migrations/0011_friend_chat.sql`, `docs/design/26-social-friends-party-chat.md` §3.4).
 * A conversation is a {@link ChatClient} whose room id is the friend's user id, so the lobby chat's
 * controller and panel serve it unchanged. `supabase-friend-chat.ts` is the adapter.
 */

import type { ChatClient, ChatResult } from "./chat-client";
import type { Unsubscribe } from "./social-client";

/** Unread messages from one friend. */
export interface UnreadEntry {
  readonly userId: string;
  readonly handle: string;
  readonly count: number;
  /** The newest unread message, plain text. */
  readonly preview: string;
  /** Epoch milliseconds of the newest unread message. */
  readonly at: number;
}

/** A notice the owner posted for every player. */
export interface SystemNotice {
  readonly id: number;
  readonly title: string;
  readonly body: string;
  readonly titleZh: string | null;
  readonly bodyZh: string | null;
  /** Epoch milliseconds. */
  readonly at: number;
}

/**
 * The room id of every {@link ChatClient} call is the friend's user id. Reading a conversation's
 * history marks the friend's messages as read. A call fails with `unavailable` until the migration is
 * applied, so the client can hide the feature instead of reporting a network error.
 */
export interface FriendChatClient extends ChatClient {
  unread(): Promise<ChatResult<readonly UnreadEntry[]>>;
  notices(): Promise<ChatResult<readonly SystemNotice[]>>;
  /** Call `onChange` when a message to the player may have arrived from anyone. */
  watchInbox(onChange: () => void): Unsubscribe;
}
