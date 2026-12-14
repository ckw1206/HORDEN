/**
 * `ui/settings/coop-view` — the "Play together" lobby's view model
 * (`docs/design/17-backend-and-services.md` co-op amendment). The UI knows only this port;
 * `app/coop` implements it over the lobby client and the WebRTC transport, so no UI module imports
 * a service.
 */

export type CoopMode = "survival";
export type CoopDifficulty = "Easy" | "Normal" | "Hard";

export type CoopPhase =
  /** Not in a lobby: the create and join forms show. */
  | "idle"
  /** A create, join or leave call is in flight. */
  | "busy"
  /** In an open lobby, waiting for players and ready flags. */
  | "lobby"
  /** The host started; peers are connecting. */
  | "connecting"
  /** Every player is connected to every other: the run can start. */
  | "ready";

export type CoopMessage =
  | "badName"
  | "notFound"
  | "started"
  | "versionMismatch"
  | "full"
  | "rateLimited"
  | "tooFew"
  | "notReady"
  | "network"
  | "failed"
  | "lobbyClosed"
  | "connectFailed"
  | "inviteFailed"
  | "relayUnavailable"
  | "relayAuth"
  | "relayNotMember"
  | "relayMissing"
  | "relayNotConfigured";

export interface CoopMemberView {
  readonly slot: number;
  readonly name: string;
  readonly heroId: string;
  readonly ready: boolean;
  readonly isMe: boolean;
  readonly isHost: boolean;
  /** Once connecting: this player's link to me is open (always true for me). */
  readonly connected: boolean;
}

export interface CoopInvitableView {
  readonly id: string;
  readonly handle: string;
  /** An invite to this lobby is already out. */
  readonly invited: boolean;
}

export interface CoopUiState {
  /** The backend has co-op (Supabase configured). When false the screen explains and offers nothing. */
  readonly available: boolean;
  /** Co-op needs Google sign-in, as cloud save does. */
  readonly signedIn: boolean;
  /** This browser can open WebRTC data channels. */
  readonly supported: boolean;
  readonly phase: CoopPhase;
  readonly message: CoopMessage | null;
  /** The lobby's id, for the chat to follow; `null` outside a lobby. */
  readonly lobbyId: string | null;
  /** The 6-character join code, or `null` outside a lobby. */
  readonly code: string | null;
  readonly isHost: boolean;
  readonly maxPlayers: number;
  readonly mode: CoopMode;
  readonly difficulty: CoopDifficulty;
  readonly members: readonly CoopMemberView[];
  /** The host can start now: two or more players, all ready. */
  readonly canStart: boolean;
  /** Online friends who can be invited into this lobby now. */
  readonly invitable: readonly CoopInvitableView[];
}

export interface CoopCreateOptions {
  readonly difficulty: CoopDifficulty;
  readonly maxPlayers: number;
}

export interface CoopPort {
  getState(): CoopUiState;
  subscribe(listener: () => void): () => void;
  /** Re-check sign-in and any lobby the player is still in; the panel calls it when it opens. */
  refresh(): void;
  create(options: CoopCreateOptions): void;
  join(code: string): void;
  setReady(ready: boolean): void;
  /** Host only. */
  start(): void;
  /** Invite an online friend into the open lobby. */
  invite(friendId: string): void;
  /** Leave the lobby (the host closes it). */
  leave(): void;
  dismissMessage(): void;
}

export const COOP_IDLE_STATE: CoopUiState = {
  available: false,
  signedIn: false,
  supported: true,
  phase: "idle",
  message: null,
  lobbyId: null,
  code: null,
  isHost: false,
  maxPlayers: 4,
  mode: "survival",
  difficulty: "Normal",
  members: [],
  canStart: false,
  invitable: [],
};
