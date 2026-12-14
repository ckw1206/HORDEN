/**
 * `ui/settings/social-view` — the Friends window's view model
 * (`docs/design/26-social-friends-party-chat.md` §5). The UI knows only this port; `app/social`
 * implements it over the social client, so no UI module imports a service.
 */

export type SocialPresence = "online" | "in-lobby" | "in-run" | "offline";

export type SocialMessage =
  | "requestSent"
  | "nowFriends"
  | "notFound"
  | "self"
  | "alreadyFriends"
  | "rateLimited"
  | "tooMany"
  | "network"
  | "failed"
  | "codeChanged"
  | "inviteExpired";

export interface FriendView {
  readonly id: string;
  readonly handle: string;
  readonly presence: SocialPresence;
}
export interface RequestView {
  readonly id: string;
  readonly handle: string;
}
export interface BlockedView {
  readonly id: string;
  /** `null` when the player has left the boards. */
  readonly handle: string | null;
}

export interface InviteView {
  readonly id: string;
  readonly fromHandle: string;
  readonly players: number;
  readonly maxPlayers: number;
  readonly difficulty: string;
}

/** Unread messages from one friend. */
export interface UnreadView {
  readonly id: string;
  readonly handle: string;
  readonly count: number;
  /** The newest unread message, plain text. */
  readonly preview: string;
  /** Epoch milliseconds. */
  readonly at: number;
}

/** A notice the owner posted for every player; the UI picks the language. */
export interface NoticeView {
  readonly id: number;
  readonly title: string;
  readonly body: string;
  readonly titleZh: string | null;
  readonly bodyZh: string | null;
  /** Epoch milliseconds. */
  readonly at: number;
  /** The player has opened the notifications since it arrived. */
  readonly seen: boolean;
}

export interface SocialUiState {
  /** The backend has friends (Supabase configured). */
  readonly available: boolean;
  readonly signedIn: boolean;
  /** The player has a leaderboard name, which is their public handle. */
  readonly hasHandle: boolean;
  readonly handle: string | null;
  /** The shareable friend code, eight characters without the dash. */
  readonly friendCode: string | null;
  readonly busy: boolean;
  readonly message: SocialMessage | null;
  readonly friends: readonly FriendView[];
  readonly incoming: readonly RequestView[];
  readonly outgoing: readonly RequestView[];
  readonly blocked: readonly BlockedView[];
  /** Lobby invites waiting for an answer. */
  readonly invites: readonly InviteView[];
  /** The Friends window is open (from the Camp button or the notifications). */
  readonly windowOpen: boolean;
  /** The friend whose conversation the window shows, or `null` for the lists. */
  readonly chatWith: string | null;
  /** The server has friend messages (its migration is applied). */
  readonly messagesReady: boolean;
  /** Friends with unread messages, newest first; never the open conversation. */
  readonly unread: readonly UnreadView[];
  /** The owner's notices, newest first. */
  readonly notices: readonly NoticeView[];
}

export interface SocialPort {
  getState(): SocialUiState;
  subscribe(listener: () => void): () => void;
  /** Re-check sign-in and reload the lists; the Camp button calls it on mount and the window when it opens. */
  refresh(): void;
  /** By handle or friend code. */
  addFriend(target: string): void;
  accept(id: string): void;
  decline(id: string): void;
  /** Remove a friend or cancel an outgoing request. */
  remove(id: string): void;
  block(id: string): void;
  unblock(id: string): void;
  /** Accept: join the inviter's lobby (the Play together window opens). */
  acceptInvite(id: string): void;
  declineInvite(id: string): void;
  regenerateCode(): void;
  dismissMessage(): void;
  /** Open the Friends window, on a friend's conversation when `chatWith` is given. */
  openWindow(chatWith?: string | null): void;
  closeWindow(): void;
  /** Show a friend's conversation in the window, or the lists for `null`. */
  openChat(friendId: string | null): void;
  /** The player has read the notices shown. */
  markNoticesSeen(): void;
}

export const SOCIAL_IDLE_STATE: SocialUiState = {
  available: false,
  signedIn: false,
  hasHandle: false,
  handle: null,
  friendCode: null,
  busy: false,
  message: null,
  friends: [],
  incoming: [],
  outgoing: [],
  blocked: [],
  invites: [],
  windowOpen: false,
  chatWith: null,
  messagesReady: false,
  unread: [],
  notices: [],
};
