/**
 * `ui/settings/leaderboard-view` — the Leaderboard page's view model (`17-backend-and-services.md`
 * §15.6, D-706). The UI knows only this port; `app/cloud` implements it over the cloud client, so no UI
 * module imports a service.
 */

export type BoardMode = "classic" | "survival" | "defense";
export type BoardDifficulty = "Easy" | "Normal" | "Hard";

/** Players in a ranked run: a solo board and one board per co-op team size. */
export const BOARD_TEAM_SIZES = [1, 2, 3, 4] as const;
export type BoardTeamSize = (typeof BOARD_TEAM_SIZES)[number];

export interface BoardSelection {
  readonly mode: BoardMode;
  readonly teamSize: BoardTeamSize;
  readonly difficulty: BoardDifficulty;
  /** `""` is the default map. */
  readonly mapId: string;
  readonly creatureId: string;
}

/** A map the boards are split by. */
export interface BoardMap {
  readonly id: string;
  readonly name: string;
  readonly nameZhHant: string;
}

export interface BoardHero {
  readonly id: string;
  readonly name: string;
  readonly nameZhHant: string;
}

export interface BoardRowView {
  readonly rank: number;
  /** The player, or on a team board every member of the run, joined. */
  readonly name: string;
  /** Classic: seconds. Survival and defense: score. */
  readonly value: number;
  readonly kills: number;
  readonly level: number;
  readonly hasBuild: boolean;
  readonly isMe: boolean;
}

/** `unavailable`: the server has no goddess or team boards yet (before migration 0010). */
export type BoardLoad = "idle" | "loading" | "error" | "unavailable";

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
  readonly maps: readonly BoardMap[];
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
  maps: [],
  selection: { mode: "survival", teamSize: 1, difficulty: "Normal", mapId: "", creatureId: "" },
  load: "idle",
  rows: [],
  mine: null,
  recent: [],
};
