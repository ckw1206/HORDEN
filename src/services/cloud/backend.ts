/**
 * `services/cloud/backend.ts` — the narrow interface the sync engine talks to
 * (`17-backend-and-services.md` §8). The engine knows nothing about Supabase or
 * Google; `supabase-backend.ts` is the one adapter and tests use a fake.
 */

/** The four stores that sync, as in `saves.store` (`17` §8; `history` is `12-save.md` §17). */
export type CloudStore = "profile" | "settings" | "characters" | "history";

/** One record: `key` is `""` for profile, settings and history, the character id for characters. */
export interface RecordRef {
  readonly store: CloudStore;
  readonly key: string;
}

/** A row as the server holds it. `envelope` is the save envelope's JSON text. */
export interface RemoteRow extends RecordRef {
  readonly envelope: string;
  readonly rev: number;
  readonly deviceId: string;
  readonly updatedAt: number;
}

export type PutResult =
  | { readonly status: "ok"; readonly rev: number }
  /** `row` is the current server row, or `null` when the server holds none. */
  | { readonly status: "conflict"; readonly row: RemoteRow | null }
  | { readonly status: "rejected"; readonly reason: string };

/** The public face of a player on the boards (`17` §15.6). Never an email or a Google name. */
export interface LeaderboardProfile {
  readonly displayName: string;
  readonly hidden: boolean;
  /** True when this call put the player on the boards, under a default name. */
  readonly created: boolean;
}

export type ProfileResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: "bad-name" | "name-taken" | "rate-limited" | "unauthenticated" | "unknown";
    };

/**
 * One board: a mode, a hero, a difficulty, a map, a team size and the content version the run was
 * played against (`17` §15.6, D-706). The map is `""` for the default map.
 */
export interface BoardQuery {
  readonly mode: "classic" | "survival" | "defense";
  readonly creatureId: string;
  readonly difficulty: "Easy" | "Normal" | "Hard";
  readonly contentVersion: string;
  readonly mapId: string;
  /** Players in the run, 1 to 4. */
  readonly teamSize: number;
}

export interface BoardRow {
  readonly rank: number;
  readonly displayName: string;
  /** Classic: seconds (lower wins). Survival and defense: score (higher wins). */
  readonly value: number;
  readonly runTimeS: number;
  readonly score: number;
  readonly totalKills: number;
  readonly playerLevel: number;
  readonly hasBuild: boolean;
  readonly verifiedAt: number;
  readonly isMe: boolean;
}

export type SubmissionStatus = "pending" | "running" | "verified" | "rejected" | "stale" | "error";

export interface MySubmission {
  readonly id: string;
  readonly createdAt: number;
  readonly status: SubmissionStatus;
  readonly reason: string | null;
  readonly mode: string;
  readonly creatureId: string;
  readonly difficulty: string;
  readonly score: number;
  readonly runTimeS: number;
}

export type SubmitResult =
  | { readonly status: "queued" | "duplicate"; readonly id: string }
  | { readonly status: "rejected"; readonly reason: string };

/** The leaderboard calls (`17` §15). Reads work signed out; the rest need a session. */
export interface LeaderboardClient {
  /** The caller's profile; the first call puts every signed-in player on the boards. */
  join(): Promise<LeaderboardProfile>;
  setProfile(displayName: string, hidden: boolean): Promise<ProfileResult>;
  /** `tapeBase64` is the gzip tape blob; `claim` is the snake_case JSON `run_submit` validates. */
  submit(tapeBase64: string, claim: Record<string, unknown>): Promise<SubmitResult>;
  mySubmissions(limit: number): Promise<MySubmission[]>;
  top(query: BoardQuery, limit: number, offset: number): Promise<BoardRow[]>;
  /** The caller's own row on a board, even outside the page shown; `null` when they have none. */
  myRank(query: BoardQuery): Promise<{ rank: number; value: number } | null>;
  /**
   * False while the server predates migration 0010: it has only solo Classic and Survival boards,
   * and refuses goddess and team runs. Absent means true.
   */
  hasModeBoards?(): Promise<boolean>;
}

export interface CloudSession {
  readonly userId: string;
}

import type { CoopBackend } from "../net";
import type { ChatClient, SocialClient } from "../social";

export interface CloudClient {
  /** The signed-in session, or `null`. Never throws. */
  getSession(): Promise<CloudSession | null>;
  /** Starts the Google OAuth redirect. The page navigates away; the promise may never settle. */
  signInWithGoogle(): Promise<void>;
  signOut(): Promise<void>;
  onSessionChange(listener: (session: CloudSession | null) => void): () => void;
  /** Every record the caller owns. Throws when offline. */
  getAll(): Promise<RemoteRow[]>;
  /** Compare-and-set write: succeeds only when the server revision equals `baseRev` (0 = no row). */
  put(ref: RecordRef, envelope: string, baseRev: number, deviceId: string): Promise<PutResult>;
  /** "Delete my cloud data": removes the caller's rows and auth user, then signs out. */
  deleteAllData(): Promise<void>;
  /** The leaderboard calls; absent in a client that has none (a test double). */
  readonly leaderboard?: LeaderboardClient;
  /** The co-op lobby calls and signalling room; absent in a client that has none (a test double). */
  readonly coop?: CoopBackend;
  /** The friends calls; absent in a client that has none (a test double). */
  readonly social?: SocialClient;
  /** The lobby chat calls; absent in a client that has none (a test double). */
  readonly chat?: ChatClient;
}

export function refId(ref: RecordRef): string {
  return `${ref.store}:${ref.key}`;
}
