/**
 * `ui/settings/chat-view` — the lobby and in-run chat's view model
 * (`docs/design/26-social-friends-party-chat.md` §5). The UI knows only this port; `app/chat`
 * implements it over the chat client.
 */

export type ChatError =
  "rateLimited" | "duplicate" | "tooLong" | "empty" | "banned" | "network" | "failed" | "reported";

export interface ChatLineView {
  readonly id: number;
  readonly userId: string;
  readonly name: string;
  readonly body: string;
  readonly mine: boolean;
  /** Epoch milliseconds the line arrived, for the in-run overlay's fade. */
  readonly at: number;
}

export interface ChatUiState {
  /** The backend has chat (Supabase configured). */
  readonly available: boolean;
  /** The lobby the chat belongs to, or `null` outside a lobby. */
  readonly lobbyId: string | null;
  /** The player's "Chat: on / off" setting. Off hides every line and the input. */
  readonly enabled: boolean;
  readonly lines: readonly ChatLineView[];
  readonly sending: boolean;
  readonly error: ChatError | null;
}

export type ChatReportReason = "abuse" | "spam" | "other";

export interface ChatPort {
  getState(): ChatUiState;
  subscribe(listener: () => void): () => void;
  send(body: string): void;
  /** Hide a player's lines for this session. */
  mute(userId: string): void;
  unmute(userId: string): void;
  /** Block on the server (also ends a friendship and hides them everywhere). */
  block(userId: string): void;
  report(messageId: number, reason: ChatReportReason): void;
  setEnabled(enabled: boolean): void;
  dismissError(): void;
}

export const CHAT_IDLE_STATE: ChatUiState = {
  available: false,
  lobbyId: null,
  enabled: true,
  lines: [],
  sending: false,
  error: null,
};
