/**
 * `ui/settings/cloud-view` — the cloud-save panel's view model (`17-backend-and-services.md` §9).
 * The UI knows only this port; `app/cloud` implements it over the sync engine, so no UI module
 * imports a service.
 */

import type { CoopPort } from "./coop-view";
import type { ChatPort } from "./chat-view";
import type { SocialPort } from "./social-view";
import type { LeaderboardPort } from "./leaderboard-view";

export type CloudSyncStatus = "idle" | "syncing" | "offline" | "error";

/** A figure the conflict dialog shows for one side of a diverged record. */
export type CloudFactKey = "essence" | "gold" | "heroes" | "runs" | "bestScore" | "tier";

export interface CloudFact {
  readonly key: CloudFactKey;
  readonly value: number;
}

export interface CloudConflictSide {
  /** Epoch ms the record was last saved; `0` when unknown. */
  readonly updatedAt: number;
  readonly facts: readonly CloudFact[];
}

export interface CloudConflictView {
  /** True when the record is one hero's, not the profile. */
  readonly heroRecord: boolean;
  readonly local: CloudConflictSide;
  readonly remote: CloudConflictSide;
}

export type CloudMessage = "signInFailed" | "deleted" | "deleteFailed";

export type CloudChoice = "local" | "remote" | "later";

export interface CloudUiState {
  readonly signedIn: boolean;
  readonly status: CloudSyncStatus;
  /** A sign-in redirect, sign-out, sync or delete is in flight. */
  readonly busy: boolean;
  readonly message: CloudMessage | null;
  /** The record the player has to choose a side for, if any. */
  readonly conflict: CloudConflictView | null;
}

export interface CloudPort {
  /** The leaderboard controls (`17` §15.6); absent when the backend has none. */
  readonly leaderboard?: LeaderboardPort;
  /** The "Play together" lobby (co-op amendment to `17`); absent when the backend has none. */
  readonly coop?: CoopPort;
  /** Friends and presence (`26`); absent when the backend has none. */
  readonly social?: SocialPort;
  /** Lobby and in-run chat (`26`); absent when the backend has none. */
  readonly chat?: ChatPort;
  /** The open friend conversation in the Friends window (`26` §3.4); absent when the backend has none. */
  readonly friendChat?: ChatPort;
  getState(): CloudUiState;
  subscribe(listener: () => void): () => void;
  signIn(): void;
  signOut(): void;
  syncNow(): void;
  deleteData(): void;
  resolveConflict(choice: CloudChoice): void;
}

export const CLOUD_IDLE_STATE: CloudUiState = {
  signedIn: false,
  status: "idle",
  busy: false,
  message: null,
  conflict: null,
};
