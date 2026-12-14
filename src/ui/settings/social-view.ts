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
  | "codeTooSoon"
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
};
