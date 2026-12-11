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

export type LeaderboardMessage =
  "saved" | "badName" | "nameTaken" | "rateLimited" | "failed" | "left";

export interface LeaderboardUiState {
  /** Signed in with cloud save; the profile and submit controls need it. */
  readonly signedIn: boolean;
  /** The name shown on the boards, or `null` before the player has joined. */
  readonly displayName: string | null;
  readonly hidden: boolean;
  /** Submit finished runs by themselves. */
  readonly autoSubmit: boolean;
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
  /** Join the boards, or rename and show/hide an existing profile. */
  saveProfile(name: string, hidden: boolean): void;
  leave(): void;
  setAutoSubmit(on: boolean): void;
}

export const LEADERBOARD_IDLE_STATE: LeaderboardUiState = {
  signedIn: false,
  displayName: null,
  hidden: false,
  autoSubmit: true,
  busy: false,
  message: null,
  heroes: [],
  selection: { mode: "survival", creatureId: "", difficulty: "Normal" },
  load: "idle",
  rows: [],
  mine: null,
  recent: [],
};
