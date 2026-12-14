/**
 * `ui/settings/leaderboard-view` — the leaderboard panel's view model (`17-backend-and-services.md`
 * §15.6). The UI knows only this port; `app/cloud` implements it over the cloud client, so no UI
 * module imports a service.
 */

export type BoardMode = "classic" | "survival";
export type BoardDifficulty = "Easy" | "Normal" | "Hard";

export interface BoardSelection {
  readonly mode: BoardMode;
  readonly creatureId: string;
  readonly difficulty: BoardDifficulty;
}

export interface BoardHero {
  readonly id: string;
  readonly name: string;
  readonly nameZhHant: string;
}

export interface BoardRowView {
  readonly rank: number;
  readonly name: string;
  /** Classic: seconds. Survival: score. */
  readonly value: number;
  readonly kills: number;
  readonly level: number;
  readonly hasBuild: boolean;
  readonly isMe: boolean;
}

export type BoardLoad = "idle" | "loading" | "error";

export type SubmissionView = "queued" | "verified" | "rejected" | "stale" | "error";

export interface SubmissionRowView {
  readonly id: string;
  readonly status: SubmissionView;
  readonly mode: BoardMode;
  readonly creatureId: string;
  readonly value: number;
  /** A short code for a refusal, shown in the player's language by the panel. */
  readonly reason: string | null;
}

export type LeaderboardMessage = "saved" | "badName" | "nameTaken" | "rateLimited" | "failed";

export interface LeaderboardUiState {
  /** Signed in with cloud save; every signed-in player is on the boards. */
  readonly signedIn: boolean;
  /** The name shown on the boards, or `null` until the profile has loaded. */
  readonly displayName: string | null;
  /** The first sign-in put the player on the boards under a default name: ask once for theirs. */
  readonly namePrompt: boolean;
  readonly busy: boolean;
  readonly message: LeaderboardMessage | null;
  readonly heroes: readonly BoardHero[];
  readonly selection: BoardSelection;
  readonly load: BoardLoad;
  readonly rows: readonly BoardRowView[];
  /** The caller's own place when they are not among the rows. */
  readonly mine: { readonly rank: number; readonly value: number } | null;
  readonly recent: readonly SubmissionRowView[];
}

export interface LeaderboardPort {
  getState(): LeaderboardUiState;
  subscribe(listener: () => void): () => void;
  /** Load the board and the player's recent runs; the panel calls it when it opens. */
  refresh(): void;
  select(patch: Partial<BoardSelection>): void;
  /** Rename the player on the boards. */
  saveProfile(name: string): void;
  /** Close the first sign-in prompt; the name stays as it is. */
  closeNamePrompt(): void;
}

export const LEADERBOARD_IDLE_STATE: LeaderboardUiState = {
  signedIn: false,
  displayName: null,
  namePrompt: false,
  busy: false,
  message: null,
  heroes: [],
  selection: { mode: "survival", creatureId: "", difficulty: "Normal" },
  load: "idle",
  rows: [],
  mine: null,
  recent: [],
};
